import { db } from './config.js';
import { collection, addDoc, getDocs, deleteDoc, doc, setDoc, updateDoc, onSnapshot, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const DEFAULT_LOGO = 'https://d.top4top.io/s_38306ydrl1.jpg';
const ADMIN_ACCESS_CODE = '1988';

function normalizeTimes(value) {
  return [...new Set(String(value || '')
    .split(/[,،\n]/)
    .map(time => time.trim())
    .filter(Boolean))];
}

function normalizeWhatsapp(value) {
  return String(value || '').replace(/[^\d]/g, '');
}

function normalizeInstagramUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const username = trimmed.replace(/^@/, '').replace(/^instagram\.com\//i, '').replace(/^www\.instagram\.com\//i, '');
  return `https://instagram.com/${username}`;
}

const IMAGE_COMPRESSION_PROFILES = {
  'banner-image': { maxWidth: 1280, maxHeight: 720, targetBytes: 160 * 1024 },
  'service-image': { maxWidth: 900, maxHeight: 1100, targetBytes: 100 * 1024 },
  'product-image': { maxWidth: 800, maxHeight: 800, targetBytes: 90 * 1024 },
  'specialist-image': { maxWidth: 420, maxHeight: 420, targetBytes: 50 * 1024 },
  'settings-logo': { maxWidth: 420, maxHeight: 420, targetBytes: 50 * 1024 }
};

function estimateDataUrlBytes(dataUrl) {
  const base64 = String(dataUrl || '').split(',')[1] || '';
  return Math.ceil((base64.length * 3) / 4);
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
}

// Resize large Canva/phone images and encode them as compact WebP files.
window.compressImage = async function(file, options = {}) {
  const {
    maxWidth = 900,
    maxHeight = 1100,
    targetBytes = 100 * 1024,
    initialQuality = 0.82,
    minQuality = 0.55
  } = options;

  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('الملف المختار ليس صورة'));
      return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const initialScale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        let width = Math.max(1, Math.round(img.width * initialScale));
        let height = Math.max(1, Math.round(img.height * initialScale));

        const drawImage = () => {
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { alpha: true });
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
        };

        drawImage();

        let quality = initialQuality;
        let output = canvas.toDataURL('image/webp', quality);
        const outputType = output.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';

        while (estimateDataUrlBytes(output) > targetBytes && quality > minQuality) {
          quality = Math.max(minQuality, quality - 0.07);
          output = canvas.toDataURL(outputType, quality);
        }

        while (estimateDataUrlBytes(output) > targetBytes && (width > 360 || height > 360)) {
          width = Math.max(1, Math.round(width * 0.85));
          height = Math.max(1, Math.round(height * 0.85));
          drawImage();
          output = canvas.toDataURL(outputType, Math.max(minQuality, 0.68));
        }

        const originalAlreadyOptimal = img.width <= maxWidth &&
          img.height <= maxHeight &&
          file.size <= targetBytes &&
          file.size <= estimateDataUrlBytes(output);

        resolve(originalAlreadyOptimal ? event.target.result : output);
      };
      img.onerror = error => reject(error);
    };
    reader.onerror = error => reject(error);
  });
};

// Modal functions
window.openModal = function(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.style.display = 'block';
  }
}

window.closeModal = function(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.style.display = 'none';
  }
}

// Close modals when clicking outside
window.onclick = function(event) {
  if (event.target.classList.contains('modal')) {
    event.target.style.display = "none";
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const lockScreen = document.getElementById('admin-lock-screen');
  const lockForm = document.getElementById('admin-lock-form');
  const lockInput = document.getElementById('admin-lock-code');
  const lockError = document.getElementById('admin-lock-error');
  const sidebarItems = document.querySelectorAll('.sidebar li');
  const sections = document.querySelectorAll('.panel-section');
  const sidebarToggle = document.getElementById('sidebar-toggle');
  const sidebar = document.querySelector('.sidebar');
  const settingsLogoInput = document.getElementById('settings-logo');
  const settingsLogoButton = document.getElementById('settings-logo-button');
  const settingsLogoPreview = document.getElementById('settings-logo-preview');
  const settingsLogoStatus = document.getElementById('settings-logo-status');

  function unlockAdmin() {
    document.body.classList.remove('admin-locked');
    if (lockScreen) lockScreen.classList.add('hidden');
    sessionStorage.setItem('adminAccessGranted', 'true');
  }

  if (sessionStorage.getItem('adminAccessGranted') === 'true') {
    unlockAdmin();
  } else if (lockInput) {
    lockInput.focus();
  }

  if (lockForm) {
    lockForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (lockInput.value.trim() === ADMIN_ACCESS_CODE) {
        lockInput.value = '';
        unlockAdmin();
        return;
      }

      if (lockError) lockError.textContent = 'الرمز غير صحيح';
      lockInput.value = '';
      lockInput.focus();
    });
  }

  if (settingsLogoPreview && !settingsLogoPreview.getAttribute('src')) {
    settingsLogoPreview.src = DEFAULT_LOGO;
  }

  if (settingsLogoButton && settingsLogoInput) {
    settingsLogoButton.addEventListener('click', () => {
      settingsLogoInput.click();
    });
  }

  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener('click', () => {
      sidebar.classList.toggle('hidden');
    });
  }

  sidebarItems.forEach(item => {
    item.addEventListener('click', () => {
      // Remove active class from all
      sidebarItems.forEach(li => li.classList.remove('active'));
      sections.forEach(sec => sec.classList.remove('active'));

      // Add active class to clicked item
      item.classList.add('active');
      const targetId = item.getAttribute('data-target');
      const targetSection = document.getElementById(targetId);
      if (targetSection) {
        targetSection.classList.add('active');
      }
      
      // Hide sidebar after selection on mobile
      if (sidebar && window.innerWidth <= 768) {
         sidebar.classList.add('hidden');
      }
    });
  });

  // Data arrays
  let banners = [];
  let products = [];
  let services = [];
  let editingServiceId = null;
  let specialists = [];
  let editingSpecialistId = null;
  let bookings = [];
  let times = [];
  let dates = [];
  let currentTab = 'pending';

  function getSpecialistBookings(specialist) {
    return bookings.filter(booking => {
      const sameSpecialist = booking.specialistId === specialist.id ||
        booking.specialist === specialist.name ||
        String(booking.service || '').includes(`مع ${specialist.name}`);
      return sameSpecialist;
    });
  }

  function getBookingSlotLabel(booking) {
    if (booking.dateValue || booking.timeValue) {
      return `${booking.dateValue || ''}${booking.timeValue ? ' - ' + booking.timeValue : ''}`.trim();
    }

    return booking.date || 'وقت محجوز';
  }

  // Real-time Listeners
  onSnapshot(collection(db, "banners"), (snapshot) => {
    banners = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderBanners();
  });

  onSnapshot(collection(db, "products"), (snapshot) => {
    products = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderProducts();
  });

  onSnapshot(collection(db, "services"), (snapshot) => {
    services = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderServices();
  });

  onSnapshot(collection(db, "specialists"), (snapshot) => {
    specialists = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderSpecialists();
  });

  onSnapshot(collection(db, "times"), (snapshot) => {
    times = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderTimes();
  });

  onSnapshot(query(collection(db, "dates"), orderBy("createdAt", "asc")), (snapshot) => {
    dates = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderDates();
  });

  onSnapshot(collection(db, "bookings"), (snapshot) => {
    bookings = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    renderBookings();
    renderSpecialists();
  });
  
  onSnapshot(doc(db, "settings", "general"), (docSnap) => {
    if (docSnap.exists()) {
      const data = docSnap.data();
      document.getElementById('settings-name').value = data.name || '';
      document.getElementById('settings-whatsapp').value = data.whatsapp || '';
      document.getElementById('settings-instagram').value = data.instagram || '';
      document.getElementById('settings-hours').value = data.hours || '';
      if (settingsLogoInput) {
        settingsLogoInput.setAttribute('data-base64', data.logo || DEFAULT_LOGO);
      }
      if (settingsLogoPreview) {
        settingsLogoPreview.src = data.logo || DEFAULT_LOGO;
      }
      if (settingsLogoStatus) {
        settingsLogoStatus.textContent = data.logo ? 'تم تحميل اللوكو الحالي' : 'اختر صورة من جهازك';
      }
    }
  });

  // Render Functions
  function renderBanners() {
    const tbody = document.getElementById('banners-tbody');
    if (!tbody) return;
    tbody.innerHTML = banners.map(b => `
      <tr>
        <td><img src="${b.image || ''}" width="60" style="border-radius:5px;" /></td>
        <td>${b.title}</td>
        <td><span style="color: ${b.status === 'نشط' ? '#4caf50' : '#f44336'};">${b.status}</span></td>
        <td>
          <button class="btn btn-sm btn-danger" onclick="deleteItem('banners', '${b.id}')">حذف</button>
        </td>
      </tr>
    `).join('');
  }

  function renderProducts() {
    const tbody = document.getElementById('products-tbody');
    if (!tbody) return;
    tbody.innerHTML = products.map(p => `
      <tr>
        <td><img src="${p.image || ''}" width="50" style="border-radius:5px;" /></td>
        <td>${p.name}</td>
        <td>${Number(p.price).toLocaleString()} د.ع</td>
        <td>${p.qty}</td>
        <td>
          <button class="btn btn-sm btn-danger" onclick="deleteItem('products', '${p.id}')">حذف</button>
        </td>
      </tr>
    `).join('');
  }

  function renderServices() {
    const tbody = document.getElementById('services-tbody');
    if (!tbody) return;
    tbody.innerHTML = services.map(s => `
      <tr>
        <td><img src="${s.image || ''}" width="50" style="border-radius:5px;" /></td>
        <td>${s.name}</td>
        <td>${Number(s.price).toLocaleString()} د.ع</td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn-sm btn-edit" onclick="editService('${s.id}')" aria-label="تعديل الخدمة">✏️ تعديل</button>
            <button type="button" class="btn btn-sm btn-danger" onclick="deleteItem('services', '${s.id}')">حذف</button>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function renderSpecialists() {
    const tbody = document.getElementById('specialists-tbody');
    if (!tbody) return;
    tbody.innerHTML = specialists.map(s => {
      const specialistTimes = Array.isArray(s.times) ? s.times : [];
      const specialistBookings = getSpecialistBookings(s);
      return `
      <tr>
        <td><img src="${s.image || ''}" width="50" style="border-radius:5px;" /></td>
        <td>
          <strong>${s.name}</strong>
          <div class="specialist-times">
            ${specialistTimes.length ? specialistTimes.map(time => `
              <span class="specialist-time-chip">
                ${time}
                <button type="button" onclick="removeSpecialistTime('${s.id}', '${encodeURIComponent(time)}')">×</button>
              </span>
            `).join('') : '<span style="color: var(--text-muted); font-size: 0.85em;">لا توجد أوقات خاصة</span>'}
          </div>
          <div class="specialist-time-add">
            <input type="text" id="specialist-time-${s.id}" placeholder="وقت جديد" />
            <button class="btn btn-sm btn-primary" onclick="addSpecialistTime('${s.id}')">إضافة</button>
          </div>
          <div class="specialist-bookings">
            <span class="specialist-bookings-title">الحجوزات الحالية</span>
            ${specialistBookings.length ? specialistBookings.map(booking => `
              <div class="specialist-booking-chip">
                <div>
                  <strong>${getBookingSlotLabel(booking)}</strong>
                  <span>${booking.customer || 'زبون'} - ${booking.status || 'محجوز'}</span>
                </div>
                <button type="button" class="btn btn-sm btn-danger" onclick="releaseSpecialistBooking('${booking.id}')">رفع الحجز</button>
              </div>
            `).join('') : '<span style="color: var(--text-muted); font-size: 0.85em;">لا توجد حجوزات على هذه المختصة</span>'}
          </div>
        </td>
        <td>
          <label style="cursor: pointer;">
            <input type="checkbox" ${s.onLeave ? 'checked' : ''} onchange="toggleSpecialistStatus('${s.id}', ${!!s.onLeave})"> مجازة
          </label>
        </td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn-sm btn-edit" onclick="editSpecialist('${s.id}')" aria-label="تعديل المختص">✏️ تعديل</button>
            <button type="button" class="btn btn-sm btn-danger" onclick="deleteItem('specialists', '${s.id}')">حذف</button>
          </div>
        </td>
      </tr>
    `}).join('');
  }

  function renderTimes() {
    const tbody = document.getElementById('times-tbody');
    if (!tbody) return;
    tbody.innerHTML = times.map(t => `
      <tr>
        <td>${t.value}</td>
        <td>
          <button class="btn btn-sm btn-danger" onclick="deleteItem('times', '${t.id}')">حذف</button>
        </td>
      </tr>
    `).join('');
  }

  function renderDates() {
    const tbody = document.getElementById('dates-tbody');
    if (!tbody) return;
    tbody.innerHTML = dates.map(d => `
      <tr>
        <td>${d.name}</td>
        <td>
          <button class="btn btn-sm btn-danger" onclick="deleteItem('dates', '${d.id}')">حذف</button>
        </td>
      </tr>
    `).join('');
  }

  window.renderBookings = function() {
    const bookingsContainer = document.getElementById('bookings-container');
    if (!bookingsContainer) return;

    const filteredBookings = bookings.filter(b => 
      currentTab === 'pending' ? b.status === 'قيد الانتظار' : b.status === 'مؤكد'
    );

    if (filteredBookings.length === 0) {
      bookingsContainer.innerHTML = '<p style="text-align:center; color: var(--text-muted); padding: 20px;">لا توجد مواعيد في هذا القسم.</p>';
      return;
    }

    const buildAdminWhatsappMessage = (b) => [
      `مرحباً ${b.customer || ''}، نود تأكيد موعدك:`,
      `الخدمة: ${b.service || ''}`,
      `التاريخ: ${b.dateValue || b.date || ''}`,
      `الوقت: ${b.timeValue || ''}`,
      `الاسم: ${b.customer || ''}`,
      `الرقم: ${b.phone || ''}`,
      `العنوان: ${b.address || b.notes || ''}`
    ].filter(line => !line.endsWith(': ')).join('\n');

    bookingsContainer.innerHTML = filteredBookings.map(b => `
      <div class="booking-card" style="border-right-color: ${b.color || '#e91e63'};">
        <div class="booking-card-header">
          <span class="booking-id">طلب #${b.id.substring(0,6)}</span>
          <span class="booking-status status-${b.status === 'مؤكد' ? 'confirmed' : 'pending'}">${b.status}</span>
        </div>
        <div class="booking-info">
          <div class="info-item">
            <span class="info-label">الزبون</span>
            <span class="info-value">${b.customer}</span>
          </div>
          <div class="info-item">
            <span class="info-label">الخدمة</span>
            <span class="info-value">${b.service}</span>
          </div>
          <div class="info-item">
            <span class="info-label">التاريخ والوقت</span>
            <span class="info-value" style="direction: ltr; display: inline-block;">${b.date}</span>
          </div>
          <div class="info-item">
            <span class="info-label">رقم الهاتف</span>
            <span class="info-value" style="direction: ltr; display: inline-block;">+${b.phone}</span>
          </div>
          <div class="info-item">
            <span class="info-label">العنوان</span>
            <span class="info-value">${b.address || b.notes || 'غير محدد'}</span>
          </div>
        </div>
        <div class="booking-actions">
          ${b.status === 'قيد الانتظار' ? `<button class="btn btn-approve" onclick="approveBooking('${b.id}')">موافقة</button>` : ''}
          <a href="https://wa.me/${b.phone}?text=${encodeURIComponent(buildAdminWhatsappMessage(b))}" target="_blank" class="btn btn-whatsapp text-center" style="text-decoration: none; display: flex; align-items: center; justify-content: center;">تأكيد عبر واتساب</a>
          <button class="btn btn-danger" onclick="deleteItem('bookings', '${b.id}')">حذف</button>
        </div>
      </div>
    `).join('');
  }

  // Save Functions
  window.saveDate = async function() {
    try {
      const name = document.getElementById('date-name').value;
      if(!name) return alert('يرجى إدخال اسم اليوم');
      
      const formattedDate = name;

      await addDoc(collection(db, "dates"), { name, value: formattedDate, createdAt: serverTimestamp() });
      closeModal('date-modal');
      document.getElementById('date-name').value = '';
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  window.saveTime = async function() {
    try {
      const value = document.getElementById('time-value').value;
      if(!value) return alert('يرجى إدخال الوقت');
      
      await addDoc(collection(db, "times"), { value });
      closeModal('time-modal');
      document.getElementById('time-value').value = '';
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  window.saveBanner = async function() {
    try {
      const title = document.getElementById('banner-title').value;
      const status = document.getElementById('banner-status').value;
      const imageInput = document.getElementById('banner-image');
      const image = imageInput.getAttribute('data-base64') || '';
      
      if(!title) return alert('يرجى إدخال عنوان البنر');
      
      await addDoc(collection(db, "banners"), { title, status, image });
      closeModal('banner-modal');
      document.getElementById('banner-title').value = '';
      imageInput.removeAttribute('data-base64');
      imageInput.value = '';
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  window.saveProduct = async function() {
    try {
      const name = document.getElementById('product-name').value;
      const price = document.getElementById('product-price').value;
      const qty = document.getElementById('product-qty').value;
      const desc = document.getElementById('product-desc').value;
      const imageInput = document.getElementById('product-image');
      const image = imageInput.getAttribute('data-base64') || '';
      
      if(!name || !price) return alert('يرجى إدخال اسم وسعر المنتج');
      
      await addDoc(collection(db, "products"), { name, price: Number(price), qty: Number(qty), desc, image });
      closeModal('product-modal');
      document.getElementById('product-name').value = '';
      document.getElementById('product-price').value = '';
      document.getElementById('product-qty').value = '1';
      document.getElementById('product-desc').value = '';
      imageInput.removeAttribute('data-base64');
      imageInput.value = '';
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  function resetServiceForm() {
    const imageInput = document.getElementById('service-image');
    editingServiceId = null;
    document.getElementById('service-name').value = '';
    document.getElementById('service-price').value = '';
    imageInput.removeAttribute('data-base64');
    imageInput.value = '';
    document.getElementById('service-modal-title').textContent = 'إضافة خدمة جديدة';
    document.getElementById('service-save-button').textContent = 'حفظ';
    const compressionStatus = imageInput.nextElementSibling;
    if (compressionStatus?.classList.contains('image-compression-status')) {
      compressionStatus.remove();
    }
  }

  window.openNewServiceModal = function() {
    resetServiceForm();
    openModal('service-modal');
  };

  window.editService = function(id) {
    const service = services.find(item => item.id === id);
    if (!service) return;

    const imageInput = document.getElementById('service-image');
    editingServiceId = id;
    document.getElementById('service-name').value = service.name || '';
    document.getElementById('service-price').value = service.price || '';
    imageInput.value = '';
    if (service.image) {
      imageInput.setAttribute('data-base64', service.image);
    } else {
      imageInput.removeAttribute('data-base64');
    }
    document.getElementById('service-modal-title').textContent = 'تعديل الخدمة';
    document.getElementById('service-save-button').textContent = 'حفظ التعديلات';
    openModal('service-modal');
  };

  window.saveService = async function() {
    try {
      const name = document.getElementById('service-name').value;
      const price = document.getElementById('service-price').value;
      const imageInput = document.getElementById('service-image');
      const image = imageInput.getAttribute('data-base64') || '';
      
      if(!name || !price) return alert('يرجى إدخال اسم وسعر الخدمة');
      
      const serviceData = { name, price: Number(price), image };
      if (editingServiceId) {
        await updateDoc(doc(db, "services", editingServiceId), serviceData);
      } else {
        await addDoc(collection(db, "services"), serviceData);
      }
      closeModal('service-modal');
      resetServiceForm();
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  function resetSpecialistForm() {
    const imageInput = document.getElementById('specialist-image');
    const timeEntryGroup = document.getElementById('specialist-time-entry-group');
    const timesEditGroup = document.getElementById('specialist-times-edit-group');
    const timesEditList = document.getElementById('specialist-times-edit-list');
    editingSpecialistId = null;
    document.getElementById('specialist-name').value = '';
    document.getElementById('specialist-time').value = '';
    imageInput.removeAttribute('data-base64');
    imageInput.value = '';
    timeEntryGroup.hidden = false;
    timesEditGroup.hidden = true;
    timesEditList.replaceChildren();
    document.getElementById('specialist-modal-title').textContent = 'إضافة متخصصة جديدة';
    document.getElementById('specialist-save-button').textContent = 'حفظ';
    const compressionStatus = imageInput.nextElementSibling;
    if (compressionStatus?.classList.contains('image-compression-status')) {
      compressionStatus.remove();
    }
  }

  window.openNewSpecialistModal = function() {
    resetSpecialistForm();
    openModal('specialist-modal');
  };

  function appendSpecialistEditTimeField(value = '', editable = false) {
    const list = document.getElementById('specialist-times-edit-list');
    const row = document.createElement('div');
    const input = document.createElement('input');
    const editButton = document.createElement('button');

    row.className = 'specialist-edit-time-row';
    input.type = 'text';
    input.className = 'specialist-edit-time-input';
    input.value = value;
    input.placeholder = 'مثال: 10:00 صباحا';
    input.readOnly = !editable;

    editButton.type = 'button';
    editButton.className = 'btn btn-sm btn-edit';
    editButton.textContent = editable ? '✓ تم' : '✏️ تعديل';
    editButton.setAttribute('aria-label', 'تعديل الوقت');
    editButton.addEventListener('click', () => {
      input.readOnly = !input.readOnly;
      editButton.textContent = input.readOnly ? '✏️ تعديل' : '✓ تم';
      if (!input.readOnly) input.focus();
    });

    row.append(input, editButton);
    list.append(row);
  }

  window.addSpecialistEditTimeField = function() {
    appendSpecialistEditTimeField('', true);
  };

  window.editSpecialist = function(id) {
    const specialist = specialists.find(item => item.id === id);
    if (!specialist) return;

    const imageInput = document.getElementById('specialist-image');
    const timeEntryGroup = document.getElementById('specialist-time-entry-group');
    const timesEditGroup = document.getElementById('specialist-times-edit-group');
    const timesEditList = document.getElementById('specialist-times-edit-list');
    editingSpecialistId = id;
    document.getElementById('specialist-name').value = specialist.name || '';
    document.getElementById('specialist-time').value = '';
    timeEntryGroup.hidden = true;
    timesEditGroup.hidden = false;
    timesEditList.replaceChildren();
    const specialistTimes = Array.isArray(specialist.times) ? specialist.times : [];
    if (specialistTimes.length) {
      specialistTimes.forEach(time => appendSpecialistEditTimeField(time));
    } else {
      appendSpecialistEditTimeField('', true);
    }
    imageInput.value = '';
    if (specialist.image) {
      imageInput.setAttribute('data-base64', specialist.image);
    } else {
      imageInput.removeAttribute('data-base64');
    }
    document.getElementById('specialist-modal-title').textContent = 'تعديل المختص';
    document.getElementById('specialist-save-button').textContent = 'حفظ التعديلات';
    openModal('specialist-modal');
  };

  window.saveSpecialist = async function() {
    try {
      const name = document.getElementById('specialist-name').value;
      const imageInput = document.getElementById('specialist-image');
      const image = imageInput.getAttribute('data-base64') || '';
      const timeValue = editingSpecialistId
        ? [...document.querySelectorAll('#specialist-times-edit-list .specialist-edit-time-input')].map(input => input.value).join('،')
        : document.getElementById('specialist-time')?.value || '';
      const times = normalizeTimes(timeValue);
      
      if(!name) return alert('يرجى إدخال اسم المتخصصة');
      
      const specialistData = { name, image, times };
      if (editingSpecialistId) {
        await updateDoc(doc(db, "specialists", editingSpecialistId), specialistData);
      } else {
        await addDoc(collection(db, "specialists"), { ...specialistData, onLeave: false });
      }
      closeModal('specialist-modal');
      resetSpecialistForm();
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  window.toggleSpecialistStatus = async function(id, currentStatus) {
    try {
      await updateDoc(doc(db, "specialists", id), { onLeave: !currentStatus });
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء تحديث الحالة');
    }
  };

  window.addSpecialistTime = async function(id) {
    try {
      const input = document.getElementById(`specialist-time-${id}`);
      const newTimes = normalizeTimes(input?.value || '');
      if (newTimes.length === 0) return alert('يرجى إدخال الوقت');
      const specialist = specialists.find(item => item.id === id);
      const currentTimes = Array.isArray(specialist?.times) ? specialist.times : [];
      const times = [...new Set([...currentTimes, ...newTimes])];
      await updateDoc(doc(db, "specialists", id), { times });
      input.value = '';
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء إضافة الوقت');
    }
  };

  window.removeSpecialistTime = async function(id, encodedTime) {
    try {
      const time = decodeURIComponent(encodedTime);
      const specialist = specialists.find(item => item.id === id);
      const currentTimes = Array.isArray(specialist?.times) ? specialist.times : [];
      const times = currentTimes.filter(item => item !== time);
      await updateDoc(doc(db, "specialists", id), { times });
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء حذف الوقت');
    }
  };

  window.releaseSpecialistBooking = async function(id) {
    if(confirm('هل تريد رفع هذا الحجز وفتح الوقت مرة أخرى؟')) {
      try {
        await deleteDoc(doc(db, "bookings", id));
      } catch (e) {
        console.error(e);
        alert('حدث خطأ أثناء رفع الحجز');
      }
    }
  };

  window.saveSettings = async function() {
    try {
      const name = document.getElementById('settings-name').value;
      const whatsapp = normalizeWhatsapp(document.getElementById('settings-whatsapp').value);
      const instagram = normalizeInstagramUrl(document.getElementById('settings-instagram').value);
      const hours = document.getElementById('settings-hours').value;
      const logoInput = document.getElementById('settings-logo');
      const logo = logoInput?.getAttribute('data-base64') || DEFAULT_LOGO;

      if(!whatsapp) return alert('يرجى إدخال رقم واتساب صحيح');
      
      await setDoc(doc(db, "settings", "general"), { name, whatsapp, instagram, hours, logo });
      alert('تم حفظ الإعدادات بنجاح!');
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ');
    }
  };

  window.deleteItem = async function(collectionName, id) {
    if(confirm('هل أنت متأكد من الحذف؟')) {
      try {
        await deleteDoc(doc(db, collectionName, id));
      } catch (e) {
        console.error(e);
        alert('حدث خطأ أثناء الحذف');
      }
    }
  };

  window.approveBooking = async function(id) {
    try {
      await updateDoc(doc(db, "bookings", id), { status: 'مؤكد' });
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الموافقة');
    }
  };

  // Automatically compress images on file select
  const fileInputs = document.querySelectorAll('input[type="file"]');
  fileInputs.forEach(input => {
    input.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (file) {
        const profile = IMAGE_COMPRESSION_PROFILES[e.target.id] || {};
        const form = e.target.closest('form');
        const saveButton = form?.querySelector('button[onclick^="save"], button[type="submit"]');
        let statusElement = e.target.id === 'settings-logo' ? settingsLogoStatus : e.target.nextElementSibling;

        if (!statusElement || (e.target.id !== 'settings-logo' && !statusElement.classList.contains('image-compression-status'))) {
          statusElement = document.createElement('small');
          statusElement.className = 'image-compression-status';
          statusElement.style.cssText = 'display:block;margin-top:6px;color:var(--text-muted);';
          e.target.insertAdjacentElement('afterend', statusElement);
        }

        const originalButtonText = saveButton?.textContent;
        if (saveButton) {
          saveButton.disabled = true;
          saveButton.textContent = 'جاري ضغط الصورة...';
        }
        statusElement.textContent = 'جاري تقليص الصورة مع الحفاظ على الوضوح...';

        try {
          const base64 = await window.compressImage(file, profile);
          const compressedBytes = estimateDataUrlBytes(base64);
          e.target.setAttribute('data-base64', base64);
          if (e.target.id === 'settings-logo') {
            if (settingsLogoPreview) settingsLogoPreview.src = base64;
          }
          statusElement.textContent = `تم تقليص الصورة من ${formatFileSize(file.size)} إلى ${formatFileSize(compressedBytes)}`;
        } catch (err) {
          console.error('Error compressing image:', err);
          e.target.removeAttribute('data-base64');
          statusElement.textContent = 'تعذر ضغط الصورة، يرجى اختيار صورة أخرى';
        } finally {
          if (saveButton) {
            saveButton.disabled = false;
            saveButton.textContent = originalButtonText;
          }
        }
      }
    });
  });

  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      tabBtns.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      currentTab = e.target.getAttribute('data-tab');
      renderBookings();
    });
  });
});
