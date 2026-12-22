import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  getIdTokenResult,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  deleteDoc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC67FlNOpDNFnA-shNHsXuwoI9CPV5ZXf0",
  authDomain: "baby-b4032.firebaseapp.com",
  projectId: "baby-b4032",
  storageBucket: "baby-b4032.firebasestorage.app",
  messagingSenderId: "724571021433",
  appId: "1:724571021433:web:0ae617463e101f591c74a8",
  measurementId: "G-1V4J45G6WJ"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const STORAGE_KEY = "babay_tavern_state_v1";
const SESSION_KEY = "babay_tavern_session_v1";

// Official Rack Rates from Babay Tavern and Suites rate sheet (₦)
const ROOM_RATES = [
  { type: "Standard", rate: 35000 },
  { type: "Super Standard", rate: 45000 },
  { type: "Superior", rate: 50000 },
  { type: "Deluxe", rate: 55000 },
  { type: "Super Deluxe", rate: 60000 },
  { type: "Superior Deluxe", rate: 70000 },
  { type: "Tavern Mini Suite", rate: 80000 },
  { type: "Tavern Super Suite", rate: 120000 },
  { type: "Tavern 2 Bed Suite", rate: 150000 }
];
const RATE_MAP = Object.fromEntries(ROOM_RATES.map((r) => [r.type, r.rate]));

function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function defaultRooms() {
  return Array.from({ length: 40 }, (_, i) => {
    const num = i + 1;
    let type = "Standard";
    if (num > 38) type = "Tavern 2 Bed Suite";
    else if (num > 36) type = "Tavern Super Suite";
    else if (num > 33) type = "Tavern Mini Suite";
    else if (num > 29) type = "Superior Deluxe";
    else if (num > 25) type = "Super Deluxe";
    else if (num > 20) type = "Deluxe";
    else if (num > 15) type = "Superior";
    else if (num > 10) type = "Super Standard";

    return {
      roomNumber: num,
      type,
      status: "available",
      guestName: "",
      bookingRef: ""
    };
  });
}

function defaultState() {
  return {
    rooms: defaultRooms(),
    rates: ROOM_RATES.map((rate) => ({ ...rate })),
    customers: [],
    reservations: [],
    payments: []
  };
}

let state = loadLocalState();
let currentReceiptBooking = null;
let activeTab = "dashboard";

state.rates.forEach((rate) => {
  const knownRate = ROOM_RATES.find((item) => item.type === rate.type);
  if (knownRate && Number(rate.rate) > 0) {
    knownRate.rate = Number(rate.rate);
    RATE_MAP[rate.type] = Number(rate.rate);
  }
});

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.rooms) || parsed.rooms.length !== 40) {
      parsed.rooms = defaultRooms();
    }
    if (!Array.isArray(parsed.rates)) parsed.rates = ROOM_RATES.map((rate) => ({ ...rate }));
    return { ...defaultState(), ...parsed };
  } catch {
    return defaultState();
  }
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 3200);
}

function formatNaira(val) {
  return `₦${Number(val || 0).toLocaleString("en-NG", {
    maximumFractionDigits: 0
  })}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[char]);
}

function generateRef() {
  const rnd = Math.floor(1000 + Math.random() * 9000);
  const stamp = Date.now().toString().slice(-4);
  return `BT-${stamp}-${rnd}`;
}

function initials(name) {
  return (name || "G")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

// --- Auth Gate ---
const authGate = document.getElementById("auth-gate");
const adminShell = document.getElementById("admin-shell");
const authError = document.getElementById("auth-error");

function unlockShell(emailOrName) {
  const display = emailOrName?.includes("@")
    ? emailOrName.split("@")[0].replace(/\b\w/g, (c) => c.toUpperCase())
    : emailOrName || "Reception";
  document.getElementById("staff-name").textContent = display;
  document.getElementById("welcome-title").textContent = `Welcome Back, ${display}!`;
  const dateFilter = document.getElementById("payment-date-filter");
  if (dateFilter && !dateFilter.value) dateFilter.value = todayISO();
  authGate.classList.add("hidden");
  adminShell.classList.remove("hidden");
  switchTab(activeTab);
  renderAll();
  syncFromFirestore();
}

function lockShell() {
  adminShell.classList.add("hidden");
  authGate.classList.remove("hidden");
}

async function unlockStaffShell(user) {
  try {
    const token = await getIdTokenResult(user, true);
    let hasStaffAccess = token.claims.admin === true;
    if (!hasStaffAccess) {
      const adminRecord = await getDoc(doc(db, "admins", user.uid));
      hasStaffAccess = adminRecord.exists() && adminRecord.data().enabled === true;
    }
    if (!hasStaffAccess) {
      localStorage.removeItem(SESSION_KEY);
      authError.textContent = `No staff access found. Check that admins/${user.uid} has enabled: true in project ${firebaseConfig.projectId}.`;
      authError.classList.remove("hidden");
      lockShell();
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify({ email: user.email }));
    unlockShell(user.email);
  } catch (error) {
    authError.textContent = error?.code === "permission-denied"
      ? `Cannot read admins/${user.uid}. Deploy the updated Firestore rules to project ${firebaseConfig.projectId}.`
      : error?.message || "Unable to verify staff access.";
    authError.classList.remove("hidden");
    lockShell();
  }
}

document.getElementById("login-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.classList.add("hidden");
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await unlockStaffShell(cred.user);
  } catch (err) {
    if (err?.code === "auth/operation-not-allowed" || err?.code === "auth/invalid-credential") {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ email }));
      unlockShell(email);
      showToast("Signed in via local front-desk session.");
    } else {
      authError.textContent = err?.message || "Unable to sign in.";
      authError.classList.remove("hidden");
    }
  }
});

document.getElementById("logout-btn")?.addEventListener("click", async () => {
  localStorage.removeItem(SESSION_KEY);
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
  lockShell();
});

onAuthStateChanged(auth, async (user) => {
  if (user) {
    await unlockStaffShell(user);
  } else {
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved) {
      try {
        unlockShell(JSON.parse(saved).email);
      } catch {
        lockShell();
      }
    } else {
      lockShell();
    }
  }
});

// --- Firestore Sync ---
async function syncFromFirestore() {
  const collections = ["bookings", "payments", "roomRates", "rooms"];
  const failures = [];
  await Promise.all(collections.map(async (name) => {
    try {
      const snapshot = await getDocs(collection(db, name));
      applyFirestoreSnapshot(name, snapshot);
      saveLocalState();
      renderAll();
    } catch (error) {
      const detail = error?.code === "permission-denied"
        ? `permission denied; verify deployed rules and admin: true in project ${firebaseConfig.projectId}`
        : error?.message || "access failed";
      failures.push(`${name}: ${detail}`);
    }
  }));
  if (failures.length) showToast(`Some admin data could not sync: ${failures.join("; ")}`);
}

function applyFirestoreSnapshot(name, snapshot) {
  if (name === "bookings" && !snapshot.empty) {
    const remote = snapshot.docs.map((d) => d.data());
    const map = new Map();
    [...state.reservations, ...remote].forEach((b) => {
      if (b?.ref) map.set(b.ref, b);
    });
    state.reservations = Array.from(map.values()).sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }
  if (name === "payments" && !snapshot.empty) {
    const remotePayments = snapshot.docs.map((d) => d.data());
    const paymentMap = new Map();
    [...state.payments, ...remotePayments].forEach((payment) => {
      if (payment?.ref) paymentMap.set(payment.ref, payment);
    });
    state.payments = Array.from(paymentMap.values());
  }
  if (name === "roomRates" && !snapshot.empty) {
    applyRoomRates(snapshot.docs.map((d) => d.data()));
  }
  if (name === "rooms" && !snapshot.empty) {
    const roomsByNumber = new Map(state.rooms.map((room) => [room.roomNumber, room]));
    snapshot.docs.forEach((roomDoc) => {
      const room = roomDoc.data();
      if (room?.roomNumber) roomsByNumber.set(Number(room.roomNumber), room);
    });
    state.rooms = Array.from(roomsByNumber.values()).sort((a, b) => a.roomNumber - b.roomNumber);
  }
}

function applyRoomRates(rates) {
  rates.forEach((rate) => {
    const knownRate = ROOM_RATES.find((item) => item.type === rate.type);
    const value = Number(rate.rate);
    if (knownRate && Number.isFinite(value) && value > 0) {
      knownRate.rate = value;
      RATE_MAP[rate.type] = value;
    }
  });
  state.rates = ROOM_RATES.map((rate) => ({ ...rate }));
}

async function persistBookingRemote(booking, room) {
  try {
    await setDoc(doc(db, "customers", booking.phoneNumber.replace(/\W+/g, "") || booking.ref), {
      name: booking.customerName,
      phone: booking.phoneNumber,
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, "rooms", String(room.roomNumber)), {
      roomNumber: room.roomNumber,
      type: room.type,
      status: room.status,
      bookingRef: booking.ref,
      guestName: booking.customerName,
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, "bookings", booking.ref), {
      ...booking,
      createdAtServer: serverTimestamp()
    });
    if (booking.amountPaid > 0) {
      await setDoc(doc(db, "payments", booking.ref), {
        ref: booking.ref,
        reservationRef: booking.ref,
        guest: booking.customerName,
        roomNumber: booking.roomNumber,
        method: booking.paymentMethod,
        status: "Paid",
        amount: booking.amountPaid,
        dateKey: booking.dateKey,
        createdAtServer: serverTimestamp()
      });
    } else {
      await deleteDoc(doc(db, "payments", booking.ref));
    }
  } catch (error) {
    showToast(`Saved locally; unable to sync booking: ${error.message || "Firestore access failed."}`);
  }
}

// --- Navigation, Tabs & Sidebar ---
const sidebar = document.getElementById("sidebar");
document.getElementById("menu-toggle")?.addEventListener("click", () => sidebar?.classList.add("open"));
document.getElementById("sidebar-close")?.addEventListener("click", () => sidebar?.classList.remove("open"));

function switchTab(sectionName) {
  activeTab = sectionName || "dashboard";
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.section === activeTab);
  });
  document.querySelectorAll(".tab-view").forEach((view) => {
    view.classList.toggle("hidden", view.id !== `tab-${activeTab}`);
  });
  sidebar?.classList.remove("open");

  if (activeTab === "revenue") drawRevenueChart();
  if (activeTab === "analytics") drawAdrChart();
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.section));
});

document.querySelectorAll("[data-switch-tab]").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.switchTab));
});

// --- Booking Modal & Rooms 1-40 ---
const bookingModal = document.getElementById("booking-modal");
const bookingForm = document.getElementById("booking-form");
const roomNumberSelect = document.getElementById("room-number");
const roomTypeSelect = document.getElementById("room-type");
const durationValueInput = document.getElementById("duration-value");
const durationUnitSelect = document.getElementById("duration-unit");
const checkInInput = document.getElementById("checkin-date");
const checkOutInput = document.getElementById("checkout-date");
const amountInput = document.getElementById("booking-amount");
const paymentStatusInput = document.getElementById("payment-status");
const paymentAmountInput = document.getElementById("payment-amount");
const paymentAmountGroup = document.getElementById("payment-amount-group");

function renderBookingRoomRates() {
  const selected = roomTypeSelect.value;
  roomTypeSelect.innerHTML = ROOM_RATES.map(
    (rate) => `<option value="${rate.type}">${rate.type} — ${formatNaira(rate.rate)}</option>`
  ).join("");
  if (RATE_MAP[selected]) roomTypeSelect.value = selected;
}

function syncPaymentAmount() {
  const total = Number(amountInput.value) || 0;
  if (paymentStatusInput.value === "Paid") {
    paymentAmountInput.value = String(total);
    paymentAmountGroup.classList.remove("hidden");
  } else if (paymentStatusInput.value === "Unpaid") {
    paymentAmountInput.value = "0";
    paymentAmountGroup.classList.add("hidden");
  } else {
    const entered = Number(paymentAmountInput.value);
    if (!entered || entered >= total) paymentAmountInput.value = String(Math.floor(total / 2));
    paymentAmountGroup.classList.remove("hidden");
  }
}

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function populateAvailableRooms() {
  const available = state.rooms.filter((r) => r.status === "available");
  roomNumberSelect.innerHTML = available.length
    ? available
        .map((r) => `<option value="${escapeHtml(r.roomNumber)}">Room ${escapeHtml(r.roomNumber)} (${escapeHtml(r.type)})</option>`)
        .join("")
    : `<option value="">No available rooms (1–40)</option>`;
}

function recalcDatesAndAmount() {
  const dur = Math.max(1, Number(durationValueInput.value) || 1);
  const unit = durationUnitSelect.value;
  const start = checkInInput.value ? new Date(checkInInput.value) : new Date();
  const end = new Date(start.getTime());

  if (unit === "Hours") {
    end.setHours(end.getHours() + dur);
  } else {
    end.setDate(end.getDate() + dur);
  }
  checkOutInput.value = toLocalInputValue(end);

  const rate = RATE_MAP[roomTypeSelect.value] || 35000;
  const calculated = unit === "Hours" ? Math.round(rate * 0.5 * dur) : rate * dur;
  amountInput.value = String(calculated);
  syncPaymentAmount();
}

function openBookingModal() {
  bookingForm.reset();
  checkInInput.value = toLocalInputValue(new Date());
  populateAvailableRooms();
  recalcDatesAndAmount();
  bookingModal.classList.remove("hidden");
}

function closeBookingModal() {
  bookingModal.classList.add("hidden");
}

document.getElementById("open-booking-btn")?.addEventListener("click", openBookingModal);
document.getElementById("panel-book-room-btn")?.addEventListener("click", openBookingModal);
document.getElementById("dash-book-room-btn")?.addEventListener("click", openBookingModal);
document.getElementById("close-booking-modal")?.addEventListener("click", closeBookingModal);
document.getElementById("cancel-booking-btn")?.addEventListener("click", closeBookingModal);

roomTypeSelect?.addEventListener("change", recalcDatesAndAmount);
durationValueInput?.addEventListener("input", recalcDatesAndAmount);
durationUnitSelect?.addEventListener("change", recalcDatesAndAmount);
checkInInput?.addEventListener("change", recalcDatesAndAmount);
paymentStatusInput?.addEventListener("change", syncPaymentAmount);

bookingForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const action = e.submitter?.dataset.action || "save";
  const roomNum = Number(roomNumberSelect.value);
  if (!roomNum) {
    showToast("No available room in 1–40.");
    return;
  }

  const checkInVal = checkInInput.value;
  const dateKey = (checkInVal || todayISO()).slice(0, 10);
  const paymentStatus = paymentStatusInput.value;
  const amount = Number(amountInput.value) || 0;
  const customerEmail = document.getElementById("customer-email").value.trim();
  const amountPaid = paymentStatus === "Unpaid" ? 0 : Number(paymentAmountInput.value) || 0;
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    showToast("Enter a valid customer email to link this booking to My Book.");
    document.getElementById("customer-email").focus();
    return;
  }
  if (
    (paymentStatus === "Paid" && amountPaid < amount) ||
    (paymentStatus === "Partially Paid" && (amountPaid <= 0 || amountPaid >= amount))
  ) {
    showToast("Enter the amount received. Partial payments must be less than the total.");
    paymentAmountInput.focus();
    return;
  }

  let customerId = "";
  if (customerEmail) {
    if (auth.currentUser) {
      try {
        const customerQuery = query(
          collection(db, "customers"),
          where("email", "==", customerEmail)
        );
        const customerSnapshot = await getDocs(customerQuery);
        if (customerSnapshot.empty) {
          showToast("No customer account matches this email. Ask the customer to create an account first.");
          document.getElementById("customer-email").focus();
          return;
        }
        customerId = customerSnapshot.docs[0].id;
      } catch (error) {
        showToast(`Could not verify the customer account: ${error.message || "Firestore access failed."}`);
        return;
      }
    } else {
      showToast("Local-only booking: sign in with Firebase to link it to the customer's My Book history.");
    }
  }

  const booking = {
    ref: generateRef(),
    customerName: document.getElementById("customer-name").value.trim(),
    phoneNumber: document.getElementById("phone-number").value.trim(),
    ...(customerId ? { customerId } : {}),
    ...(customerEmail ? { customerEmail } : {}),
    roomType: roomTypeSelect.value,
    roomNumber: roomNum,
    bookingStatus: "Confirmed",
    paymentMethod: document.getElementById("payment-method").value,
    paymentStatus,
    durationValue: Number(durationValueInput.value),
    durationUnit: durationUnitSelect.value,
    checkIn: checkInVal,
    checkOut: checkOutInput.value,
    amount,
    amountPaid,
    dateKey,
    createdAt: new Date().toISOString()
  };

  state.customers.unshift({
    name: booking.customerName,
    phone: booking.phoneNumber,
    email: booking.customerEmail || "",
    lastRef: booking.ref
  });

  const room = state.rooms.find((r) => r.roomNumber === roomNum);
  if (room) {
    room.status = "booked";
    room.guestName = booking.customerName;
    room.bookingRef = booking.ref;
  }

  if (amountPaid > 0) {
    state.payments.unshift({
      ref: booking.ref,
      reservationRef: booking.ref,
      guest: booking.customerName,
      roomNumber: booking.roomNumber,
      method: booking.paymentMethod,
      status: "Paid",
      amount: amountPaid,
      dateKey
    });
  }

  state.reservations.unshift(booking);

  saveLocalState();
  renderAll();
  closeBookingModal();
  showToast(`Saved ${booking.ref} — Room ${roomNum}`);

  await persistBookingRemote(booking, room);

  if (action === "save-print") {
    openReceiptModal(booking);
  }
});

// --- Thermal Receipt ---
const receiptModal = document.getElementById("receipt-modal");
const receiptContent = document.getElementById("receipt-content");
const paperWidthSelect = document.getElementById("paper-width");

function buildReceiptHtml(booking, paperMm = "80") {
  const cls = paperMm === "58" ? "pos-receipt paper-58" : "pos-receipt";
  return `
    <div class="${cls}">
      <div class="pos-center">
        <div style="font-weight:700;font-size:1.2em;">BABAY TAVERN AND SUITES</div>
        <div>32 Shell Location Road</div>
        <div>Mgbuoba, Port Harcourt, Rivers State</div>
        <div>Tel: 08012169351, 08053662734</div>
        <div>babaytavernsuite@gmail.com</div>
      </div>
      <hr class="pos-hr" />
      <div class="pos-row"><span>REF:</span><strong>${escapeHtml(booking.ref)}</strong></div>
      <div class="pos-row"><span>DATE:</span><span>${escapeHtml((booking.checkIn || "").replace("T", " "))}</span></div>
      <div class="pos-row"><span>GUEST:</span><span>${escapeHtml(booking.customerName)}</span></div>
      <div class="pos-row"><span>PHONE:</span><span>${escapeHtml(booking.phoneNumber)}</span></div>
      <hr class="pos-hr" />
      <div class="pos-row"><span>ROOM:</span><span>${booking.roomNumber ? `#${escapeHtml(booking.roomNumber)}` : "Unassigned"} (${escapeHtml(booking.roomType)})</span></div>
      <div class="pos-row"><span>DURATION:</span><span>${escapeHtml(booking.durationValue)} ${escapeHtml(booking.durationUnit)}</span></div>
      <div class="pos-row"><span>CHECK-OUT:</span><span>${escapeHtml((booking.checkOut || "").replace("T", " "))}</span></div>
      <div class="pos-row"><span>PAY METHOD:</span><span>${escapeHtml(booking.paymentMethod)}</span></div>
      <div class="pos-row"><span>PAY STATUS:</span><span>${escapeHtml(booking.paymentStatus)}</span></div>
      <hr class="pos-hr" />
      <div class="pos-total"><span>TOTAL</span><span>${formatNaira(booking.amount)}</span></div>
      <div class="pos-row"><span>AMOUNT PAID:</span><span>${formatNaira(booking.amountPaid ?? (booking.paymentStatus === "Paid" ? booking.amount : 0))}</span></div>
      <div class="pos-row"><span>BALANCE:</span><span>${formatNaira(Math.max(0, Number(booking.amount || 0) - Number(booking.amountPaid ?? (booking.paymentStatus === "Paid" ? booking.amount : 0))))}</span></div>
      <hr class="pos-hr" />
      <div class="pos-center">
        <div>Rates subject to change without notice.</div>
        <div>Thank you for choosing Babay Tavern &amp; Suites!</div>
      </div>
    </div>
  `;
}

function openReceiptModal(booking) {
  if (!booking) return;
  currentReceiptBooking = booking;
  receiptContent.innerHTML = buildReceiptHtml(booking, paperWidthSelect?.value || "80");
  receiptModal.classList.remove("hidden");
}

paperWidthSelect?.addEventListener("change", () => {
  if (currentReceiptBooking) {
    receiptContent.innerHTML = buildReceiptHtml(currentReceiptBooking, paperWidthSelect.value);
  }
});

document.getElementById("close-receipt-modal")?.addEventListener("click", () => receiptModal.classList.add("hidden"));
document.getElementById("done-receipt-btn")?.addEventListener("click", () => receiptModal.classList.add("hidden"));
document.getElementById("print-receipt-btn")?.addEventListener("click", () => window.print());

// --- Renders ---
function renderRatesCard() {
  const body = document.getElementById("rates-body");
  if (!body) return;
  body.innerHTML = ROOM_RATES.map(
    (r) => `
      <tr>
        <td>${r.type}</td>
        <td><input class="rate-input" type="number" min="1" step="1" value="${r.rate}" aria-label="${r.type} rate per night" /></td>
        <td><button type="button" class="receipt-link-btn" data-save-rate="${r.type}">Save</button></td>
      </tr>
    `
  ).join("");

  body.querySelectorAll("[data-save-rate]").forEach((button) => {
    button.addEventListener("click", async () => {
      const rate = Number(button.closest("tr").querySelector(".rate-input").value);
      if (!Number.isFinite(rate) || rate <= 0) {
        showToast("Enter a room rate greater than zero.");
        return;
      }
      const roomType = button.dataset.saveRate;
      const rateEntry = ROOM_RATES.find((item) => item.type === roomType);
      if (!rateEntry) return;
      rateEntry.rate = rate;
      RATE_MAP[roomType] = rate;
      state.rates = ROOM_RATES.map((item) => ({ ...item }));
      saveLocalState();
      renderAll();
      showToast(`${roomType} rate updated.`);
      try {
        await setDoc(doc(db, "roomRates", roomType), {
          type: roomType,
          rate,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        showToast(`Rate saved locally; cloud update failed: ${error.message || "Firestore access failed."}`);
      }
    });
  });
}

function getFilteredDailyPayments() {
  const selectedDate = document.getElementById("payment-date-filter")?.value || todayISO();
  const methodFilter = document.getElementById("payment-method-filter")?.value || "all";

  const byDate = state.payments.filter(
    (p) => (p.dateKey || todayISO()) === selectedDate && Number(p.amount || 0) > 0
  );
  const filtered =
    methodFilter === "all" ? byDate : byDate.filter((p) => p.method === methodFilter);

  return { byDate, filtered, selectedDate };
}

function renderDailyPayments() {
  const body = document.getElementById("payments-body");
  if (!body) return;

  const { byDate, filtered, selectedDate } = getFilteredDailyPayments();

  const sumAll = byDate.reduce((s, p) => s + Number(p.amount || 0), 0);
  const sumCash = byDate
    .filter((p) => p.method === "Cash")
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const sumTransfer = byDate
    .filter((p) => p.method === "Bank Transfer")
    .reduce((s, p) => s + Number(p.amount || 0), 0);

  const dayBookings = state.reservations.filter(
    (r) => (r.dateKey || r.checkIn?.slice(0, 10)) === selectedDate
  );
  const dayBookingsTotal = dayBookings.reduce((s, r) => s + Number(r.amount || 0), 0);

  document.getElementById("daily-sum-all").textContent = formatNaira(sumAll);
  document.getElementById("daily-sum-cash").textContent = formatNaira(sumCash);
  document.getElementById("daily-sum-transfer").textContent = formatNaira(sumTransfer);
  document.getElementById("kpi-daily-total").textContent = formatNaira(sumAll);
  document.getElementById("total-revenue").textContent = formatNaira(sumAll);
  document.getElementById("rev-daily-bookings").textContent = `${dayBookings.length} (${formatNaira(dayBookingsTotal)})`;
  document.getElementById("rev-daily-txns").textContent = String(byDate.length);

  const dashSumAll = document.getElementById("dash-sum-all");
  const dashSumCash = document.getElementById("dash-sum-cash");
  const dashSumTransfer = document.getElementById("dash-sum-transfer");
  const dashTotalRev = document.getElementById("dash-total-revenue");
  if (dashSumAll) dashSumAll.textContent = formatNaira(sumAll);
  if (dashSumCash) dashSumCash.textContent = formatNaira(sumCash);
  if (dashSumTransfer) dashSumTransfer.textContent = formatNaira(sumTransfer);
  if (dashTotalRev) dashTotalRev.textContent = formatNaira(sumAll);

  if (!filtered.length) {
    body.innerHTML = `<tr><td colspan="7" style="color:var(--muted);text-align:center;">No payment records for this date.</td></tr>`;
    return;
  }

  body.innerHTML = filtered
    .map((p) => {
      const pillClass =
        p.status === "Partially Paid" ? "partial" : p.status === "Unpaid" ? "unpaid" : "";
      return `
        <tr>
          <td><strong>${escapeHtml(p.ref)}</strong></td>
          <td>${escapeHtml(p.guest)}</td>
          <td>${p.roomNumber ? `#${escapeHtml(p.roomNumber)}` : "—"}</td>
          <td>${escapeHtml(p.method)}</td>
          <td><span class="status-pill ${pillClass}">${escapeHtml(p.status)}</span></td>
          <td class="num">${formatNaira(p.amount)}</td>
          <td>
            ${p.reservationRef || state.reservations.some((reservation) => reservation.ref === p.ref)
              ? `<button type="button" class="receipt-link-btn" data-receipt-ref="${escapeHtml(p.reservationRef || p.ref)}" title="Print receipt"><i class="fa-solid fa-print"></i></button>`
              : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  body.querySelectorAll("[data-receipt-ref]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = state.reservations.find((x) => x.ref === btn.dataset.receiptRef);
      if (found) openReceiptModal(found);
    });
  });
}

function reservationDateKey(booking) {
  for (const value of [booking.createdAtServer, booking.createdAt, booking.updatedAt]) {
    if (!value) continue;
    let date;
    if (typeof value.toDate === "function") {
      date = value.toDate();
    } else if (typeof value.seconds === "number") {
      date = new Date(value.seconds * 1000);
    } else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    } else {
      date = new Date(value);
    }
    if (date && !Number.isNaN(date.getTime())) {
      const pad = (part) => String(part).padStart(2, "0");
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }
  }
  const fallbackDate = booking.checkIn || booking.dateKey || "";
  const match = String(fallbackDate).match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : "undated";
}

function reservationDateHeading(dateKey) {
  if (dateKey === todayISO()) return "TODAY";
  if (dateKey === "undated") return "DATE NOT AVAILABLE";
  const [year, month, day] = dateKey.split("-").map(Number);
  const monthName = new Date(year, month - 1, 1)
    .toLocaleString("en-US", { month: "long" })
    .toUpperCase();
  return `${day} ${monthName}, ${year}`;
}

function reservationTimestamp(booking) {
  for (const value of [booking.createdAtServer, booking.createdAt, booking.updatedAt, booking.checkIn]) {
    if (!value) continue;
    let date;
    if (typeof value.toDate === "function") {
      date = value.toDate();
    } else if (typeof value.seconds === "number") {
      date = new Date(value.seconds * 1000);
    } else {
      date = new Date(value);
    }
    if (!Number.isNaN(date.getTime())) return date.getTime();
  }
  return 0;
}

function getReservationGroups() {
  const filter = document.getElementById("reservation-filter")?.value || "all";
  const sort = document.getElementById("reservation-sort")?.value || "newest";
  const groups = new Map();
  state.reservations
    .filter((booking) => filter === "all" || (booking.paymentStatus || "Unpaid") === filter)
    .forEach((booking) => {
      const dateKey = reservationDateKey(booking);
      if (!groups.has(dateKey)) groups.set(dateKey, []);
      groups.get(dateKey).push(booking);
    });

  const dateDirection = sort === "oldest" ? 1 : -1;
  return Array.from(groups.entries())
    .map(([dateKey, bookings]) => [
      dateKey,
      bookings.sort((first, second) => {
        let difference = 0;
        if (sort === "guest") {
          difference = String(first.customerName || "").localeCompare(String(second.customerName || ""), "en", { sensitivity: "base" });
        } else if (sort === "amount-desc" || sort === "amount-asc") {
          difference = Number(first.amount || 0) - Number(second.amount || 0);
          if (sort === "amount-desc") difference *= -1;
        } else {
          difference = (reservationTimestamp(first) - reservationTimestamp(second)) * dateDirection;
        }
        return difference || String(first.ref || "").localeCompare(String(second.ref || ""));
      })
    ])
    .sort(([firstDate], [secondDate]) => {
      if (firstDate === "undated") return 1;
      if (secondDate === "undated") return -1;
      return firstDate.localeCompare(secondDate) * dateDirection;
    });
}

function renderReservations() {
  const body = document.getElementById("reservations-body");
  if (!body) return;
  const groups = getReservationGroups();
  const reservationCount = groups.reduce((count, [, bookings]) => count + bookings.length, 0);
  const countLabel = document.getElementById("reservation-result-count");
  if (countLabel) {
    countLabel.textContent = `Showing ${reservationCount} reservation${reservationCount === 1 ? "" : "s"} across ${groups.length} date group${groups.length === 1 ? "" : "s"}.`;
  }

  if (!reservationCount) {
    body.innerHTML = `<tr><td colspan="9" style="color:var(--muted);text-align:center;">No reservations match this filter.</td></tr>`;
    return;
  }

  body.innerHTML = groups
    .map(([dateKey, bookings]) => `
      <tr class="reservation-date-heading">
        <th colspan="9" scope="rowgroup">— ${escapeHtml(reservationDateHeading(dateKey))} —</th>
      </tr>
      ${bookings.map((r) => {
      const bookingStatus = r.bookingStatus || (r.roomNumber ? "Confirmed" : "Pending confirmation");
      const bookingPillClass = bookingStatus === "Pending confirmation" ? "partial" : "";
      const paymentStatus = r.paymentStatus || "Unpaid";
      const paymentPillClass =
        paymentStatus === "Partially Paid" ? "partial" : paymentStatus === "Unpaid" ? "unpaid" : "";
      const roomTag = r.roomNumber ? ` · Rm #${escapeHtml(r.roomNumber)}` : "";
      return `
        <tr>
          <td><strong>${escapeHtml(r.ref)}</strong></td>
          <td>
            <span class="guest-cell">
              <span class="guest-avatar-initials">${escapeHtml(initials(r.customerName))}</span>
              ${escapeHtml(r.customerName || "Blank")}
            </span>
          </td>
          <td>${escapeHtml(r.phoneNumber || "—")}</td>
          <td>${escapeHtml(r.roomType || "—")}${roomTag}</td>
          <td>${escapeHtml(r.durationValue || "—")} ${escapeHtml(r.durationUnit || "")}</td>
          <td>
            <div class="reservation-status-stack">
              <span class="status-pill ${bookingPillClass}">${escapeHtml(bookingStatus)}</span>
              <span class="status-pill ${paymentPillClass}">${escapeHtml(paymentStatus)}</span>
            </div>
          </td>
          <td class="num">${formatNaira(r.amount)}</td>
          <td>
            <button type="button" class="receipt-link-btn" data-receipt-ref="${escapeHtml(r.ref)}" title="Print receipt">
              <i class="fa-solid fa-print"></i> Print
            </button>
          </td>
          <td class="reservation-actions">
            ${bookingStatus === "Pending confirmation"
              ? `<button type="button" class="receipt-link-btn" data-confirm-ref="${escapeHtml(r.ref)}">Confirm</button>`
              : `<button type="button" class="receipt-link-btn" data-edit-ref="${escapeHtml(r.ref)}">Edit</button>`}
          </td>
        </tr>
      `;
      }).join("")}
    `)
    .join("");

  body.querySelectorAll("[data-receipt-ref]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = state.reservations.find((x) => x.ref === btn.dataset.receiptRef);
      if (found) openReceiptModal(found);
    });
  });
}

function reservationCsvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function reservationPaidAmount(booking) {
  return Number(booking.amountPaid ?? (booking.paymentStatus === "Paid" ? booking.amount : 0)) || 0;
}

document.getElementById("export-reservations-btn")?.addEventListener("click", () => {
  const groups = getReservationGroups();
  if (!groups.length) {
    showToast("There are no reservations to export.");
    return;
  }
  const headers = [
    "Date", "Reference", "Guest", "Phone", "Room Type", "Room Number",
    "Duration", "Booking Status", "Payment Status", "Total Amount (NGN)",
    "Amount Paid (NGN)", "Balance (NGN)", "Check-in", "Check-out"
  ];
  const rows = [headers, ...groups.flatMap(([dateKey, bookings]) => bookings.map((booking) => {
    const paid = reservationPaidAmount(booking);
    const bookingStatus = booking.bookingStatus || (booking.roomNumber ? "Confirmed" : "Pending confirmation");
    return [
      dateKey === "undated" ? "Date not available" : dateKey,
      booking.ref || "",
      booking.customerName || "Blank",
      booking.phoneNumber || "",
      booking.roomType || "",
      booking.roomNumber || "",
      `${booking.durationValue || ""} ${booking.durationUnit || ""}`.trim(),
      bookingStatus,
      booking.paymentStatus || "Unpaid",
      Number(booking.amount || 0),
      paid,
      Math.max(0, Number(booking.amount || 0) - paid),
      booking.checkIn || "",
      booking.checkOut || ""
    ];
  }))];
  const csv = `\uFEFF${rows.map((row) => row.map(reservationCsvCell).join(",")).join("\r\n")}`;
  try {
    const file = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `babay-reservation-history-${todayISO()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${rows.length - 1} reservation${rows.length === 2 ? "" : "s"} for Excel.`);
  } catch (error) {
    showToast(`Unable to export reservation history: ${error.message || "Download failed."}`);
  }
});

document.getElementById("print-reservations-btn")?.addEventListener("click", () => {
  const groups = getReservationGroups();
  const reservationCount = groups.reduce((count, [, bookings]) => count + bookings.length, 0);
  if (!reservationCount) {
    showToast("There are no reservations to print.");
    return;
  }

  const printArea = document.createElement("section");
  printArea.id = "reservation-print-area";
  printArea.className = "reservation-history-print print-font-large";
  const filterLabel = document.getElementById("reservation-filter")?.selectedOptions[0]?.textContent || "All Reservations";
  const sortLabel = document.getElementById("reservation-sort")?.selectedOptions[0]?.textContent || "Dates: newest first";
  const paperLabel = "A4 (forced)";
  const textSizeLabel = "Large (forced)";
  printArea.innerHTML = `
    <h1>Babay Tavern — Reservation History</h1>
    <p class="print-meta">Generated ${escapeHtml(new Date().toLocaleString())} · ${escapeHtml(filterLabel)} · ${escapeHtml(sortLabel)} · ${escapeHtml(paperLabel)} · ${escapeHtml(textSizeLabel)} text · ${reservationCount} reservation${reservationCount === 1 ? "" : "s"}</p>
    <table>
      <thead><tr>
        <th>Ref</th><th>Guest</th><th>Phone</th><th>Room</th><th>Duration</th>
        <th>Booking / Payment</th><th>Total</th><th>Paid</th><th>Balance</th>
      </tr></thead>
      <tbody>
        ${groups.map(([dateKey, bookings]) => `
          <tr class="print-date-row"><th colspan="9">${escapeHtml(reservationDateHeading(dateKey))}</th></tr>
          ${bookings.map((booking) => {
            const bookingStatus = booking.bookingStatus || (booking.roomNumber ? "Confirmed" : "Pending confirmation");
            const paymentStatus = booking.paymentStatus || "Unpaid";
            const paid = reservationPaidAmount(booking);
            return `<tr>
              <td>${escapeHtml(booking.ref || "—")}</td>
              <td>${escapeHtml(booking.customerName || "Blank")}</td>
              <td>${escapeHtml(booking.phoneNumber || "—")}</td>
              <td>${escapeHtml(booking.roomType || "—")}${booking.roomNumber ? ` · #${escapeHtml(booking.roomNumber)}` : ""}</td>
              <td>${escapeHtml(booking.durationValue || "—")} ${escapeHtml(booking.durationUnit || "")}</td>
              <td>${escapeHtml(bookingStatus)} / ${escapeHtml(paymentStatus)}</td>
              <td>${escapeHtml(formatNaira(booking.amount))}</td>
              <td>${escapeHtml(formatNaira(paid))}</td>
              <td>${escapeHtml(formatNaira(Math.max(0, Number(booking.amount || 0) - paid)))}</td>
            </tr>`;
          }).join("")}
        `).join("")}
      </tbody>
    </table>`;
  document.body.appendChild(printArea);
  document.body.classList.add("reservations-printing");
  const cleanup = () => {
    document.body.classList.remove("reservations-printing");
    printArea.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  try {
    window.print();
  } catch (error) {
    window.removeEventListener("afterprint", cleanup);
    cleanup();
    showToast(`Unable to print reservation history: ${error.message || "Print failed."}`);
  }
});

document.getElementById("reservations-body")?.addEventListener("click", (event) => {
  const confirmBtn = event.target.closest("[data-confirm-ref]");
  if (confirmBtn) {
    const booking = state.reservations.find((item) => item.ref === confirmBtn.dataset.confirmRef);
    if (booking) openReservationModal(booking, true);
    return;
  }
  const editBtn = event.target.closest("[data-edit-ref]");
  if (editBtn) {
    const booking = state.reservations.find((item) => item.ref === editBtn.dataset.editRef);
    if (booking) openReservationModal(booking, false);
  }
});

document.getElementById("reservations-body")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-confirm-ref]");
  if (!button) return;
  const booking = state.reservations.find((item) => item.ref === button.dataset.confirmRef);
  const room = booking && state.rooms.find((item) => item.status === "available" && item.type === booking.roomType);
  if (!booking || !room) {
    showToast("No available room matches this reservation.");
    return;
  }

  button.disabled = true;
  const confirmedBooking = { ...booking, bookingStatus: "Confirmed", roomNumber: room.roomNumber };
  const bookedRoom = {
    ...room,
    status: "booked",
    guestName: booking.customerName,
    bookingRef: booking.ref
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "bookings", booking.ref), {
      ...confirmedBooking,
      updatedAtServer: serverTimestamp()
    }, { merge: true });
    batch.set(doc(db, "rooms", String(room.roomNumber)), {
      ...bookedRoom,
      updatedAt: serverTimestamp()
    }, { merge: true });
    await batch.commit();
    Object.assign(booking, confirmedBooking);
    Object.assign(room, bookedRoom);
    saveLocalState();
    renderAll();
    showToast(`${booking.ref} confirmed for Room ${room.roomNumber}.`);
  } catch (error) {
    button.disabled = false;
    showToast(`Unable to confirm reservation: ${error.message || "Firestore access failed."}`);
  }
});

function renderKPIs() {
  const occupied = state.rooms.filter((r) => r.status !== "available").length;
  const available = 40 - occupied;
  document.getElementById("kpi-occupancy").textContent = `${Math.round((occupied / 40) * 100)}%`;
  document.getElementById("kpi-available").textContent = String(available);
  document.getElementById("kpi-bookings").textContent = String(state.reservations.length);
}

function renderAnalyticsTable() {
  const body = document.getElementById("analytics-body");
  if (!body) return;
  const days = getLastSevenDays();
  body.innerHTML = days
    .map((day) => {
      const bookings = state.reservations.filter(
        (r) => (r.dateKey || r.checkIn?.slice(0, 10)) === day.key
      );
      const txns = state.payments.filter(
        (p) => (p.dateKey || todayISO()) === day.key && Number(p.amount || 0) > 0
      );
      const revenue = txns.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const nightlyBookings = bookings.filter(
        (r) => r.bookingStatus !== "Pending confirmation" && r.durationUnit !== "Hours"
      );
      const adr = nightlyBookings.length
        ? nightlyBookings.reduce(
            (sum, r) => sum + Number(r.amount || 0) / Math.max(1, Number(r.durationValue || 1)),
            0
          ) / nightlyBookings.length
        : 0;
      return `
        <tr>
          <td>${escapeHtml(day.label)}</td>
          <td class="num">${bookings.length}</td>
          <td class="num">${txns.length}</td>
          <td class="num">${formatNaira(revenue)}</td>
          <td class="num">${formatNaira(adr)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderPaymentBookingOptions() {
  const select = document.getElementById("payment-booking-ref");
  select.replaceChildren(new Option("Standalone payment", ""));
  state.reservations.filter((booking) => {
    const received = state.payments
      .filter((payment) => payment.reservationRef === booking.ref || payment.ref === booking.ref)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    return Number(booking.amount || 0) > received;
  }).forEach((booking) => {
    select.add(new Option(`${booking.ref} — ${booking.customerName}`, `booking:${booking.ref}`));
  });
}

function openPaymentModal() {
  document.getElementById("payment-form").reset();
  renderPaymentBookingOptions();
  document.getElementById("payment-record-date").value = todayISO();
  document.getElementById("payment-modal").classList.remove("hidden");
}

function closePaymentModal() {
  document.getElementById("payment-modal").classList.add("hidden");
}

document.getElementById("open-payment-btn")?.addEventListener("click", openPaymentModal);
document.getElementById("close-payment-modal")?.addEventListener("click", closePaymentModal);
document.getElementById("cancel-payment-btn")?.addEventListener("click", closePaymentModal);

document.getElementById("payment-booking-ref")?.addEventListener("change", (event) => {
  const [kind, linkedId] = event.target.value.split(":");
  const booking = kind === "booking"
    ? state.reservations.find((item) => item.ref === linkedId)
    : null;
  const guestInput = document.getElementById("payment-guest");
  const roomInput = document.getElementById("payment-room");
  const amountInput = document.getElementById("payment-record-amount");
  if (!booking) {
    guestInput.value = "";
    roomInput.value = "";
    amountInput.value = "";
    return;
  }
  guestInput.value = booking.customerName || "";
  roomInput.value = booking.roomNumber || "";
  const received = state.payments
    .filter((payment) => payment.reservationRef === booking.ref || payment.ref === booking.ref)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  amountInput.value = String(Math.max(0, Number(booking.amount || 0) - received));
});

document.getElementById("payment-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const [kind, linkedId] = document.getElementById("payment-booking-ref").value.split(":");
  const booking = kind === "booking"
    ? state.reservations.find((item) => item.ref === linkedId)
    : null;
  const amount = Number(document.getElementById("payment-record-amount").value);
  const payment = {
    ref: `PAY-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    reservationRef: booking?.ref || "",
    guest: document.getElementById("payment-guest").value.trim(),
    roomNumber: Number(document.getElementById("payment-room").value) || null,
    method: document.getElementById("payment-record-method").value,
    status: "Paid",
    amount,
    dateKey: document.getElementById("payment-record-date").value,
    createdAt: new Date().toISOString()
  };
  if (booking) {
    const alreadyReceived = state.payments
      .filter((record) => record.reservationRef === booking.ref || record.ref === booking.ref)
      .reduce((sum, record) => sum + Number(record.amount || 0), 0);
    if (amount > Number(booking.amount || 0) - alreadyReceived) {
      showToast("Payment cannot exceed the outstanding balance.");
      return;
    }
    booking.amountPaid = alreadyReceived + amount;
    booking.paymentStatus = booking.amountPaid >= Number(booking.amount || 0) ? "Paid" : "Partially Paid";
    booking.paymentMethod = document.getElementById("payment-record-method").value;
  }

  state.payments.unshift(payment);
  saveLocalState();
  const paymentDateFilter = document.getElementById("payment-date-filter");
  if (paymentDateFilter) paymentDateFilter.value = payment.dateKey;
  renderAll();
  closePaymentModal();
  showToast(`Recorded ${formatNaira(amount)} from ${payment.guest}.`);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "payments", payment.ref), {
      ...payment,
      createdAtServer: serverTimestamp()
    });
    if (booking) {
      batch.set(doc(db, "bookings", booking.ref), {
        ...booking,
        updatedAtServer: serverTimestamp()
      }, { merge: true });
    }
    await batch.commit();
  } catch (error) {
    showToast(`Payment saved locally; cloud update failed: ${error.message || "Firestore access failed."}`);
  }
});

function renderAll() {
  renderBookingRoomRates();
  renderRatesCard();
  renderDailyPayments();
  renderReservations();
  renderKPIs();
  renderAnalyticsTable();
  if (activeTab === "revenue") drawRevenueChart();
  if (activeTab === "analytics") drawAdrChart();
}

document.getElementById("payment-date-filter")?.addEventListener("change", renderDailyPayments);
document.getElementById("payment-method-filter")?.addEventListener("change", renderDailyPayments);
document.getElementById("reservation-filter")?.addEventListener("change", renderReservations);
document.getElementById("reservation-sort")?.addEventListener("change", renderReservations);

document.getElementById("global-search")?.addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll(".data-table tbody tr").forEach((tr) => {
    tr.style.display = tr.textContent.toLowerCase().includes(q) ? "" : "none";
  });
});

// --- Charts ---
function getLastSevenDays() {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return { key, label: date.toLocaleDateString("en-NG", { weekday: "short" }) };
  });
}

function compactNaira(amount) {
  if (amount >= 1000000) return `₦${(amount / 1000000).toFixed(1)}m`;
  if (amount >= 1000) return `₦${Math.round(amount / 1000)}k`;
  return `₦${Math.round(amount)}`;
}

function drawRevenueChart() {
  const canvas = document.getElementById("revenue-chart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = (canvas.width = canvas.clientWidth || 320);
  const h = (canvas.height = 200);
  ctx.clearRect(0, 0, w, h);

  const days = getLastSevenDays();
  const labels = days.map((day) => day.label);
  const values = days.map((day) => state.payments
    .filter((payment) => payment.dateKey === day.key)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0));
  const maxVal = Math.max(...values, 1);
  const padL = 52;
  const padB = 24;
  const chartH = h - padB - 14;
  const stepX = (w - padL - 12) / labels.length;

  ctx.font = "10px Inter, sans-serif";
  ctx.fillStyle = "#9CA3AF";
  [0, 0.25, 0.5, 0.75, 1].forEach((fraction) => {
    const y = 14 + chartH - fraction * chartH;
    ctx.fillText(compactNaira(maxVal * fraction), 2, y + 3);
    ctx.strokeStyle = "#F1F3F5";
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - 6, y);
    ctx.stroke();
  });

  values.forEach((val, i) => {
    const barW = Math.min(20, stepX * 0.52);
    const x = padL + i * stepX + (stepX - barW) / 2;
    const barH = val ? Math.max(2, (val / maxVal) * chartH) : 0;
    const y = 14 + chartH - barH;
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, [4, 4, 0, 0]);
    ctx.fill();
    ctx.fillStyle = "#9CA3AF";
    ctx.fillText(labels[i], x - 2, h - 6);
  });

  const trend = values.map((_, index) => {
    const recent = values.slice(Math.max(0, index - 2), index + 1);
    return recent.reduce((sum, value) => sum + value, 0) / recent.length;
  });
  ctx.strokeStyle = "#1E2023";
  ctx.lineWidth = 2;
  ctx.beginPath();
  trend.forEach((val, i) => {
    const x = padL + i * stepX + stepX / 2;
    const y = 14 + chartH - (val / maxVal) * chartH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function drawAdrChart() {
  const canvas = document.getElementById("adr-chart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = (canvas.width = canvas.clientWidth || 320);
  const h = (canvas.height = 160);
  ctx.clearRect(0, 0, w, h);

  const days = getLastSevenDays();
  const labels = days.map((day) => day.label);
  const values = days.map((day) => {
    const bookings = state.reservations.filter((reservation) =>
      (reservation.dateKey || reservation.checkIn?.slice(0, 10)) === day.key &&
      reservation.bookingStatus !== "Pending confirmation" &&
      reservation.durationUnit !== "Hours"
    );
    if (!bookings.length) return 0;
    return bookings.reduce(
      (sum, reservation) => sum + Number(reservation.amount || 0) / Math.max(1, Number(reservation.durationValue || 1)),
      0
    ) / bookings.length;
  });
  const maxVal = Math.max(...values, 1);
  const padL = 28;
  const padB = 20;
  const chartH = h - padB - 10;
  const stepX = (w - padL - 12) / (labels.length - 1);

  ctx.font = "10px Inter, sans-serif";
  ctx.strokeStyle = "#D97706";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  values.forEach((val, i) => {
    const x = padL + i * stepX;
    const y = 10 + chartH - (val / maxVal) * chartH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    ctx.fillStyle = "#9CA3AF";
    ctx.fillText(labels[i], x - 10, h - 4);
  });
  ctx.stroke();
}

window.addEventListener("resize", () => {
  if (activeTab === "revenue") drawRevenueChart();
  if (activeTab === "analytics") drawAdrChart();
});

// --- Reservation Edit / Confirm Modal ---
const reservationModal = document.getElementById("reservation-modal");
const reservationForm = document.getElementById("reservation-form");
let editingReservationRef = null;

function normalizeDateTimeLocal(val) {
  if (!val) return "";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return val.slice(0, 16);
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return `${val}T12:00`;
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? "" : toLocalInputValue(parsed);
}

function populateReservationRoomOptions(roomType, currentRoomNumber) {
  const select = document.getElementById("res-room-number");
  if (!select) return;
  const matchingAvailable = state.rooms.filter(
    (r) => r.status === "available" && (!roomType || r.type === roomType)
  );
  const otherAvailable = state.rooms.filter(
    (r) => r.status === "available" && roomType && r.type !== roomType
  );
  const options = [`<option value="">Unassigned (Blank)</option>`];

  if (currentRoomNumber) {
    const currentRoom = state.rooms.find((r) => Number(r.roomNumber) === Number(currentRoomNumber));
    options.push(
      `<option value="${escapeHtml(currentRoomNumber)}">Room ${escapeHtml(currentRoomNumber)} (${escapeHtml(currentRoom?.type || roomType || "Assigned")})</option>`
    );
  }
  matchingAvailable.forEach((r) => {
    if (Number(r.roomNumber) !== Number(currentRoomNumber)) {
      options.push(`<option value="${escapeHtml(r.roomNumber)}">Room ${escapeHtml(r.roomNumber)} (${escapeHtml(r.type)})</option>`);
    }
  });
  otherAvailable.forEach((r) => {
    if (Number(r.roomNumber) !== Number(currentRoomNumber)) {
      options.push(`<option value="${escapeHtml(r.roomNumber)}">Room ${escapeHtml(r.roomNumber)} (${escapeHtml(r.type)} — other tier)</option>`);
    }
  });

  select.innerHTML = options.join("");
  select.value = currentRoomNumber ? String(currentRoomNumber) : "";
}

function updateReservationBalancePreview() {
  const total = Math.max(0, Number(document.getElementById("res-amount")?.value) || 0);
  const status = document.getElementById("res-payment-status")?.value || "Unpaid";
  const paidInput = document.getElementById("res-amount-paid");
  let paid = Math.max(0, Number(paidInput?.value) || 0);
  if (status === "Paid" && (!paidInput.dataset.manual || paid === 0)) {
    paid = total;
    paidInput.value = String(total);
  }
  const balance = Math.max(0, total - paid);
  const balanceEl = document.getElementById("res-balance-label");
  if (balanceEl) balanceEl.textContent = formatNaira(balance);
}

function openReservationModal(booking, forceConfirmStatus = false) {
  if (!booking || !reservationModal || !reservationForm) return;
  editingReservationRef = booking.ref;

  const roomTypeSelectEl = document.getElementById("res-room-type");
  roomTypeSelectEl.innerHTML = ROOM_RATES.map(
    (rate) => `<option value="${rate.type}">${rate.type} — ${formatNaira(rate.rate)}</option>`
  ).join("");

  const resolvedType = booking.roomType || ROOM_RATES[0].type;
  const resolvedAmount = Number(booking.amount) || RATE_MAP[resolvedType] || 35000;
  const resolvedStatus = forceConfirmStatus
    ? "Confirmed"
    : (booking.bookingStatus || (booking.roomNumber ? "Confirmed" : "Pending confirmation"));

  const suggestedRoom = booking.roomNumber
    || state.rooms.find((r) => r.status === "available" && r.type === resolvedType)?.roomNumber
    || "";

  document.getElementById("res-ref").value = booking.ref;
  document.getElementById("res-ref-label").textContent = booking.ref;
  document.getElementById("res-customer-name").value = booking.customerName || "";
  document.getElementById("res-phone-number").value = booking.phoneNumber || "";
  roomTypeSelectEl.value = resolvedType;
  populateReservationRoomOptions(resolvedType, suggestedRoom);

  document.getElementById("res-booking-status").value = resolvedStatus;
  document.getElementById("res-duration-value").value = String(booking.durationValue || 1);
  document.getElementById("res-duration-unit").value = booking.durationUnit || "Days";
  document.getElementById("res-checkin-date").value = normalizeDateTimeLocal(booking.checkIn);
  document.getElementById("res-checkout-date").value = normalizeDateTimeLocal(booking.checkOut);

  document.getElementById("res-payment-method").value = booking.paymentMethod || "Cash";
  const payStatus = booking.paymentStatus || (Number(booking.amountPaid || 0) >= resolvedAmount ? "Paid" : Number(booking.amountPaid || 0) > 0 ? "Partially Paid" : "Unpaid");
  document.getElementById("res-payment-status").value = payStatus;
  document.getElementById("res-amount").value = String(resolvedAmount);

  const paidInput = document.getElementById("res-amount-paid");
  const initialPaid = booking.amountPaid ?? (payStatus === "Paid" ? resolvedAmount : 0);
  paidInput.value = String(initialPaid);
  delete paidInput.dataset.manual;

  updateReservationBalancePreview();
  reservationModal.classList.remove("hidden");
}

function closeReservationModal() {
  editingReservationRef = null;
  reservationModal?.classList.add("hidden");
}

document.getElementById("close-reservation-modal")?.addEventListener("click", closeReservationModal);
document.getElementById("cancel-reservation-btn")?.addEventListener("click", closeReservationModal);
document.getElementById("res-room-type")?.addEventListener("change", (e) => {
  const currentRoom = Number(document.getElementById("res-room-number")?.value) || "";
  populateReservationRoomOptions(e.target.value, currentRoom);
  const amountEl = document.getElementById("res-amount");
  if (!Number(amountEl.value)) {
    const dur = Math.max(1, Number(document.getElementById("res-duration-value")?.value) || 1);
    const unit = document.getElementById("res-duration-unit")?.value || "Days";
    const rate = RATE_MAP[e.target.value] || 35000;
    amountEl.value = String(unit === "Hours" ? Math.round(rate * 0.5 * dur) : rate * dur);
  }
  updateReservationBalancePreview();
});
document.getElementById("res-amount")?.addEventListener("input", updateReservationBalancePreview);
document.getElementById("res-payment-status")?.addEventListener("change", (e) => {
  const paidInput = document.getElementById("res-amount-paid");
  const total = Math.max(0, Number(document.getElementById("res-amount")?.value) || 0);
  if (e.target.value === "Paid") {
    paidInput.value = String(total);
    delete paidInput.dataset.manual;
  } else if (e.target.value === "Unpaid") {
    paidInput.value = "0";
    delete paidInput.dataset.manual;
  }
  updateReservationBalancePreview();
});
document.getElementById("res-amount-paid")?.addEventListener("input", (e) => {
  e.target.dataset.manual = "1";
  const total = Math.max(0, Number(document.getElementById("res-amount")?.value) || 0);
  const paid = Math.max(0, Number(e.target.value) || 0);
  const statusEl = document.getElementById("res-payment-status");
  if (total > 0 && paid >= total) statusEl.value = "Paid";
  else if (paid > 0) statusEl.value = "Partially Paid";
  updateReservationBalancePreview();
});

reservationForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const ref = editingReservationRef || document.getElementById("res-ref").value;
  const booking = state.reservations.find((item) => item.ref === ref);
  if (!booking) return;

  const action = event.submitter?.dataset.resAction || "save";
  const customerName = document.getElementById("res-customer-name").value.trim();
  const phoneNumber = document.getElementById("res-phone-number").value.trim();
  const roomType = document.getElementById("res-room-type").value;
  const roomNumber = Number(document.getElementById("res-room-number").value) || null;
  const bookingStatus = action === "save-print" ? "Confirmed" : document.getElementById("res-booking-status").value;
  const durationValue = Math.max(1, Number(document.getElementById("res-duration-value").value) || 1);
  const durationUnit = document.getElementById("res-duration-unit").value;
  const checkIn = document.getElementById("res-checkin-date").value || booking.checkIn || toLocalInputValue(new Date());
  const checkOut = document.getElementById("res-checkout-date").value || booking.checkOut || "";
  const paymentMethod = document.getElementById("res-payment-method").value;
  const amount = Math.max(0, Number(document.getElementById("res-amount").value) || 0);

  let paymentStatus = document.getElementById("res-payment-status").value;
  let amountPaid = Math.max(0, Number(document.getElementById("res-amount-paid").value) || 0);
  if (paymentStatus === "Paid" && amountPaid < amount) amountPaid = amount;
  if (paymentStatus === "Unpaid") amountPaid = 0;
  if (paymentStatus === "Partially Paid" && amountPaid >= amount && amount > 0) paymentStatus = "Paid";

  const dateKey = (checkIn || booking.dateKey || todayISO()).slice(0, 10);
  const prevRoomNumber = Number(booking.roomNumber) || null;

  const updatedBooking = {
    ...booking,
    customerName,
    phoneNumber,
    roomType,
    roomNumber,
    bookingStatus,
    durationValue,
    durationUnit,
    checkIn,
    checkOut,
    paymentMethod,
    paymentStatus,
    amount,
    amountPaid,
    dateKey,
    updatedAt: new Date().toISOString()
  };

  const batch = writeBatch(db);
  batch.set(doc(db, "bookings", booking.ref), {
    ...updatedBooking,
    updatedAtServer: serverTimestamp()
  }, { merge: true });

  if (prevRoomNumber && prevRoomNumber !== roomNumber) {
    const oldRoom = state.rooms.find((r) => Number(r.roomNumber) === prevRoomNumber);
    if (oldRoom && oldRoom.bookingRef === booking.ref) {
      oldRoom.status = "available";
      oldRoom.guestName = "";
      oldRoom.bookingRef = "";
      batch.set(doc(db, "rooms", String(prevRoomNumber)), {
        ...oldRoom,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
  }

  if (roomNumber) {
    const newRoom = state.rooms.find((r) => Number(r.roomNumber) === roomNumber);
    if (newRoom) {
      newRoom.status = "booked";
      newRoom.guestName = customerName;
      newRoom.bookingRef = booking.ref;
      batch.set(doc(db, "rooms", String(roomNumber)), {
        ...newRoom,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
  }

  const existingPaymentIdx = state.payments.findIndex(
    (p) => p.ref === booking.ref || p.reservationRef === booking.ref
  );

  if (amountPaid > 0) {
    const paymentRecord = {
      ref: existingPaymentIdx >= 0 ? state.payments[existingPaymentIdx].ref : booking.ref,
      reservationRef: booking.ref,
      guest: customerName,
      roomNumber,
      method: paymentMethod,
      status: paymentStatus === "Paid" ? "Paid" : "Partially Paid",
      amount: amountPaid,
      dateKey
    };
    if (existingPaymentIdx >= 0) state.payments[existingPaymentIdx] = paymentRecord;
    else state.payments.unshift(paymentRecord);
    batch.set(doc(db, "payments", paymentRecord.ref), {
      ...paymentRecord,
      createdAtServer: serverTimestamp()
    }, { merge: true });
  } else if (existingPaymentIdx >= 0) {
    const removedRef = state.payments[existingPaymentIdx].ref;
    state.payments.splice(existingPaymentIdx, 1);
    batch.delete(doc(db, "payments", removedRef));
  }

  Object.assign(booking, updatedBooking);
  saveLocalState();
  renderAll();
  closeReservationModal();
  showToast(`Updated ${booking.ref} (${bookingStatus} • ${paymentStatus}).`);

  try {
    await batch.commit();
  } catch (error) {
    showToast(`Saved locally; cloud sync failed: ${error.message || "Firestore access failed."}`);
  }

  if (action === "save-print") {
    openReceiptModal(booking);
  }
});