import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where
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

const ROOM_RATES = {
  "Standard": 35000,
  "Super Standard": 45000,
  "Superior": 50000,
  "Deluxe": 55000,
  "Super Deluxe": 60000,
  "Superior Deluxe": 70000,
  "Tavern Mini Suite": 80000,
  "Tavern Super Suite": 120000,
  "Tavern 2 Bed Suite": 150000
};

const accountModal = document.getElementById("customer-modal");
const profileModal = document.getElementById("customer-profile-modal");
const authPanel = document.getElementById("customer-auth-panel");
const dashboard = document.getElementById("customer-dashboard");
const authFeedback = document.getElementById("customer-auth-feedback");
const dashboardFeedback = document.getElementById("customer-dashboard-feedback");
const profileFeedback = document.getElementById("customer-profile-feedback");
const bookingModal = document.getElementById("booking-modal");
const bookingForm = document.getElementById("booking-form");
const profileForm = document.getElementById("customer-profile-form");
const bookingItem = document.getElementById("booking-item");
const bookingFeedback = document.getElementById("booking-feedback");
let currentUser = null;
let customerProfile = null;
let customerProfileRevision = 0;
let requestedRoom = "";
let customerOrders = [];
let roomRatesError = "";
let roomRatesReady;

function openModal(modal) {
  modal?.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModal(modal) {
  modal?.classList.remove("open");
  if (!document.querySelector(".modal.open")) document.body.style.overflow = "";
}

function showAuthFeedback(message) {
  authFeedback.textContent = message;
}

function formatAuthError(error) {
  const messages = {
    "auth/invalid-credential": "The email or password is incorrect. If you are new, choose Create Account.",
    "auth/wrong-password": "The email or password is incorrect. If you are new, choose Create Account.",
    "auth/user-not-found": "No account was found for that email. Choose Create Account to register.",
    "auth/email-already-in-use": "An account already uses this email. Choose Sign In instead.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/weak-password": "Choose a password with at least six characters.",
    "auth/operation-not-allowed": "Email and password sign-in is disabled in Firebase. Enable it and try again.",
    "auth/invalid-api-key": "Firebase Authentication is not configured correctly. Please contact the site administrator.",
    "auth/network-request-failed": "Could not reach Firebase Authentication. Check your internet connection and try again.",
    "auth/too-many-requests": "Too many sign-in attempts. Wait a little and try again."
  };
  return messages[error?.code] || error?.message || "Unable to complete sign-in.";
}

function formatNaira(value) {
  return `₦${Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

async function loadRoomRates() {
  const snapshot = await getDocs(collection(db, "roomRates"));
  snapshot.docs.forEach((rateDoc) => {
    const rate = rateDoc.data();
    const value = Number(rate.rate);
    if (Object.prototype.hasOwnProperty.call(ROOM_RATES, rate.type) && Number.isFinite(value) && value > 0) {
      ROOM_RATES[rate.type] = value;
    }
  });
  Array.from(bookingItem.options).forEach((option) => {
    option.textContent = `${option.value} — ${formatNaira(ROOM_RATES[option.value])} / night`;
  });
  const cardTypes = {
    "Standard Room": "Standard",
    "Deluxe Room": "Deluxe",
    "Executive Suite": "Tavern Super Suite",
    "Presidential Suite": "Tavern 2 Bed Suite"
  };
  document.querySelectorAll(".room-card").forEach((card) => {
    const type = cardTypes[card.dataset.room];
    const price = card.querySelector(".editable-price");
    if (type && price) price.textContent = formatNaira(ROOM_RATES[type]);
  });
}

roomRatesReady = loadRoomRates().catch((error) => {
  roomRatesError = error.message || "Unable to load current room rates.";
});

function setAccountView(isSignedIn) {
  authPanel.classList.toggle("hidden", isSignedIn);
  document.getElementById("customer-account-label").textContent = isSignedIn ? "My Book" : "Sign In";
  if (!isSignedIn) {
    hideCustomerDashboard();
  }
}

function customerInitials(name) {
  const initials = String(name || "Guest")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  return initials || "G";
}

function updateCustomerIdentity(user, profile = customerProfile) {
  const name = profile?.uid === user.uid && profile.name
    ? profile.name
    : user.displayName || user.email?.split("@")[0] || "Guest";
  document.getElementById("customer-dashboard-name").textContent = name;
  document.getElementById("customer-dashboard-avatar").textContent = customerInitials(name);
  document.getElementById("customer-profile-avatar").textContent = customerInitials(name);
  document.getElementById("customer-welcome").textContent = `Welcome, ${name}. Your room reservations are listed below.`;
}

function showCustomerDashboard() {
  dashboard.classList.remove("hidden");
  document.body.classList.add("customer-dashboard-open");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateDashboardBookingLabel() {
  const label = document.getElementById("customer-book-room-label");
  if (label) {
    label.textContent = requestedRoom
      ? `Continue with ${roomTypeForItem(requestedRoom)}`
      : "Reserve a Room";
  }
}

function openCustomerDashboardForUser(user) {
  setAccountView(true);
  updateCustomerIdentity(user);
  showCustomerDashboard();
  void refreshCustomerDashboard(user);
}

function openCustomerProfile() {
  if (!currentUser) return;
  const profile = customerProfile?.uid === currentUser.uid ? customerProfile : {};
  document.getElementById("customer-profile-name").value =
    profile.name || currentUser.displayName || currentUser.email?.split("@")[0] || "";
  document.getElementById("customer-profile-phone").value = profile.phone || "";
  document.getElementById("customer-profile-email").value = currentUser.email || "";
  document.getElementById("customer-profile-avatar").textContent =
    customerInitials(document.getElementById("customer-profile-name").value);
  profileFeedback.textContent = "";
  openModal(profileModal);
}

function hideCustomerDashboard() {
  dashboard.classList.add("hidden");
  document.body.classList.remove("customer-dashboard-open");
}

function updateOrderSummary(orders) {
  document.getElementById("customer-order-count").textContent = String(orders.length);
  document.getElementById("customer-pending-count").textContent = String(
    orders.filter((booking) => booking.bookingStatus === "Pending confirmation").length
  );
  document.getElementById("customer-confirmed-count").textContent = String(
    orders.filter((booking) => booking.bookingStatus === "Confirmed" || (!booking.bookingStatus && booking.roomNumber)).length
  );
}

function roomTypeForItem(item) {
  const aliases = {
    "General Stay Inquiry": "Standard",
    "Hero Stay Reservation": "Standard",
    "Standard Room": "Standard",
    "Deluxe Room": "Deluxe",
    "Executive Suite": "Tavern Super Suite",
    "Presidential Suite": "Tavern 2 Bed Suite"
  };
  return aliases[item] || (ROOM_RATES[item] ? item : "Standard");
}

function showInquiryContact(item) {
  const title = document.getElementById("info-modal-title");
  const body = document.getElementById("info-modal-body");
  const modal = document.getElementById("info-modal");
  title.textContent = item;
  body.replaceChildren();
  const message = document.createElement("p");
  message.textContent = "Please contact our team to arrange this service.";
  const contact = document.createElement("p");
  contact.innerHTML = '<a href="tel:+2348012169351">08012169351</a> · <a href="mailto:babaytavernsuite@gmail.com">babaytavernsuite@gmail.com</a>';
  body.append(message, contact);
  openModal(modal);
}

async function openBooking(item) {
  if (!currentUser) {
    requestedRoom = item || "Standard";
    updateDashboardBookingLabel();
    showAuthFeedback("Please sign in or create an account to reserve a room.");
    openModal(accountModal);
    return;
  }

  await roomRatesReady;
  bookingItem.value = roomTypeForItem(item);
  document.getElementById("booking-name").value = customerProfile?.name || currentUser.displayName || "";
  document.getElementById("booking-email").value = currentUser.email || "";
  document.getElementById("booking-phone").value = customerProfile?.phone || "";
  const checkin = document.getElementById("booking-checkin");
  const checkout = document.getElementById("booking-checkout");
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  checkin.min = today.toISOString().slice(0, 10);
  checkin.value = checkin.min;
  checkout.min = checkin.min;
  checkout.value = tomorrow.toISOString().slice(0, 10);
  bookingFeedback.textContent = roomRatesError
    ? `Current room rates could not be refreshed: ${roomRatesError}`
    : "";
  updateBookingTotal();
  openModal(bookingModal);
}

function requestRoomFromWebsite(item) {
  requestedRoom = item || "Standard";
  updateDashboardBookingLabel();
  if (!currentUser) {
    setAccountView(false);
    showAuthFeedback("Create an account or sign in to continue with your room reservation.");
    openModal(accountModal);
    return;
  }
  openCustomerDashboardForUser(currentUser);
}

function updateBookingTotal() {
  const checkin = document.getElementById("booking-checkin").value;
  const checkout = document.getElementById("booking-checkout").value;
  const days = checkin && checkout
    ? Math.max(1, Math.ceil((Date.parse(`${checkout}T00:00:00Z`) - Date.parse(`${checkin}T00:00:00Z`)) / 86400000))
    : 1;
  const amount = (ROOM_RATES[bookingItem.value] || ROOM_RATES.Standard) * days;
  document.getElementById("booking-total").textContent = `Estimated total: ${formatNaira(amount)} for ${days} night${days === 1 ? "" : "s"}. No payment is taken online.`;
}

function renderCustomerOrders(rows) {
  const orders = document.getElementById("customer-orders");
  customerOrders = rows;
  updateOrderSummary(rows);
  if (!rows.length) {
    orders.innerHTML = '<div class="customer-empty-state"><i class="fa-solid fa-bed" aria-hidden="true"></i><strong>No reservations yet</strong><p>Your room bookings will appear here once you make a reservation.</p></div>';
    return;
  }

  const fragment = document.createDocumentFragment();
  rows.forEach((booking, index) => {
    const item = document.createElement("button");
    const status = booking.bookingStatus || (booking.roomNumber ? "Confirmed" : "Pending confirmation");
    item.type = "button";
    item.className = "customer-order-list-item";
    item.dataset.orderIndex = String(index);
    item.setAttribute("aria-haspopup", "dialog");
    item.setAttribute("aria-label", `View reservation ${booking.ref || index + 1}`);

    const main = document.createElement("span");
    main.className = "customer-order-list-main";
    const reference = document.createElement("strong");
    reference.className = "customer-order-reference";
    reference.textContent = booking.ref || "Room reservation";
    const meta = document.createElement("span");
    meta.className = "customer-order-meta";
    meta.textContent = [booking.roomType, booking.checkIn && booking.checkOut
      ? `${booking.checkIn} to ${booking.checkOut}`
      : "Dates pending"].filter(Boolean).join(" · ");
    main.append(reference, meta);

    const summary = document.createElement("span");
    summary.className = "customer-order-list-summary";
    const statusBadge = document.createElement("span");
    statusBadge.className = "customer-order-status";
    statusBadge.classList.add(status === "Confirmed" ? "is-confirmed" : status === "Pending confirmation" ? "is-pending" : "is-other");
    statusBadge.textContent = status;
    const amount = document.createElement("strong");
    amount.className = "customer-order-amount";
    amount.textContent = formatNaira(booking.amount);
    const chevron = document.createElement("i");
    chevron.className = "fa-solid fa-chevron-right customer-order-chevron";
    chevron.setAttribute("aria-hidden", "true");
    summary.append(statusBadge, amount, chevron);
    item.append(main, summary);
    fragment.append(item);
  });
  orders.replaceChildren(fragment);
}

function showCustomerOrderDetails(booking) {
  const modal = document.getElementById("info-modal");
  const title = document.getElementById("info-modal-title");
  const body = document.getElementById("info-modal-body");
  const status = booking.bookingStatus || (booking.roomNumber ? "Confirmed" : "Pending confirmation");
  const details = [
    ["Reference", booking.ref],
    ["Room type", booking.roomType],
    ["Room assignment", booking.roomNumber ? `Room ${booking.roomNumber}` : "Awaiting confirmation"],
    ["Check-in", booking.checkIn],
    ["Check-out", booking.checkOut],
    ["Guests", booking.guests],
    ["Booking status", status],
    ["Payment status", booking.paymentStatus || "Unpaid"],
    ["Payment method", booking.paymentMethod || "Awaiting confirmation"],
    ["Estimated total", formatNaira(booking.amount)],
    ["Amount paid", formatNaira(booking.amountPaid)]
  ];
  title.textContent = `Reservation ${booking.ref || ""}`.trim();
  body.replaceChildren();
  const grid = document.createElement("div");
  grid.className = "customer-order-detail-grid";
  details.forEach(([label, value]) => {
    const field = document.createElement("div");
    field.className = "customer-order-detail";
    const name = document.createElement("span");
    name.textContent = label;
    const content = document.createElement("strong");
    content.textContent = value || "—";
    field.append(name, content);
    grid.append(field);
  });
  body.append(grid);
  openModal(modal);
}

function customerOrdersCacheKey(uid) {
  return `babay_customer_orders_v1:${uid}`;
}

function clearCustomerOrdersCache(uid) {
  try {
    sessionStorage.removeItem(customerOrdersCacheKey(uid));
  } catch (error) {
    dashboardFeedback.textContent = error.message || "Unable to clear saved reservations.";
  }
}

async function loadCustomerOrders(user) {
  const orders = document.getElementById("customer-orders");
  let cachedRows = null;
  let cacheReadMessage = "";
  try {
    const cached = sessionStorage.getItem(customerOrdersCacheKey(user.uid));
    if (cached !== null) {
      const parsed = JSON.parse(cached);
      if (!Array.isArray(parsed)) throw new Error("Saved reservation data is invalid.");
      cachedRows = parsed;
      renderCustomerOrders(cachedRows);
    }
  } catch (error) {
    cacheReadMessage = error.message || "Unable to read saved reservations.";
    dashboardFeedback.textContent = cacheReadMessage;
  }

  if (cachedRows === null) {
    orders.innerHTML = '<div class="customer-empty-state" role="status"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><strong>Loading your reservations</strong><p>Please wait while we retrieve your booking details.</p></div>';
  }

  try {
    const ordersQuery = query(collection(db, "bookings"), where("customerId", "==", user.uid));
    const snapshot = await getDocs(ordersQuery);
    if (currentUser?.uid !== user.uid) return;
    const uniqueBookings = new Map();
    snapshot.docs.forEach((bookingDoc) => {
      const booking = bookingDoc.data();
      uniqueBookings.set(booking.ref || bookingDoc.id, booking);
    });
    const rows = Array.from(uniqueBookings.values())
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    renderCustomerOrders(rows);
    try {
      sessionStorage.setItem(customerOrdersCacheKey(user.uid), JSON.stringify(rows));
    } catch (error) {
      dashboardFeedback.textContent = error.message || "Reservations loaded, but the session cache could not be saved.";
    }
    if (cacheReadMessage && dashboardFeedback.textContent === cacheReadMessage) {
      dashboardFeedback.textContent = "";
    }
  } catch (error) {
    if (currentUser?.uid !== user.uid) return;
    if (cachedRows === null) {
      updateOrderSummary([]);
      orders.innerHTML = '<div class="customer-empty-state customer-empty-state-error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><strong>Unable to load your reservations</strong><p>Please check your connection and try again.</p></div>';
    }
    dashboardFeedback.textContent = `${cachedRows !== null ? "Showing saved reservations. " : ""}${error.message || "Unable to load your orders."}`;
  }
}

async function setCustomerProfile(user, profile) {
  const updatedProfile = {
    uid: user.uid,
    name: profile.name?.trim() || user.displayName || user.email?.split("@")[0] || "Guest",
    phone: profile.phone || "",
    email: user.email
  };
  await setDoc(doc(db, "customers", user.uid), {
    ...updatedProfile,
    uid: user.uid,
    updatedAt: serverTimestamp()
  }, { merge: true });
  if (currentUser?.uid === user.uid) {
    customerProfile = updatedProfile;
    customerProfileRevision += 1;
    updateCustomerIdentity(user, updatedProfile);
  }
  return updatedProfile;
}

async function refreshCustomerDashboard(user) {
  dashboardFeedback.textContent = "";
  const profileRevisionAtStart = customerProfileRevision;
  const existingProfile = customerProfile?.uid === user.uid ? customerProfile : null;
  updateCustomerIdentity(user, existingProfile);
  const ordersRequest = loadCustomerOrders(user);
  try {
    const profileDoc = await getDoc(doc(db, "customers", user.uid));
    if (currentUser?.uid !== user.uid) return;
    if (customerProfileRevision !== profileRevisionAtStart) return;
    const storedProfile = profileDoc.exists() ? profileDoc.data() : {};
    customerProfile = {
      uid: user.uid,
      name: storedProfile.name || existingProfile?.name || user.displayName || user.email?.split("@")[0] || "Guest",
      phone: storedProfile.phone || existingProfile?.phone || "",
      email: user.email
    };
    updateCustomerIdentity(user, customerProfile);
  } catch (error) {
    if (currentUser?.uid === user.uid) {
      dashboardFeedback.textContent = error.message || "Unable to load your account.";
    }
  }
  await ordersRequest;
}

function makeBookingRef() {
  const date = new Date();
  const datePart = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `BT-${datePart}-${randomPart}`;
}

document.getElementById("customer-account-btn").addEventListener("click", () => {
  if (currentUser) {
    openCustomerDashboardForUser(currentUser);
    return;
  }
  setAccountView(false);
  showAuthFeedback("");
  openModal(accountModal);
});

document.getElementById("customer-profile-btn").addEventListener("click", openCustomerProfile);

document.getElementById("customer-profile-cancel-btn").addEventListener("click", () => {
  closeModal(profileModal);
});

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) {
    profileFeedback.textContent = "Sign in again before updating your profile.";
    return;
  }
  const name = document.getElementById("customer-profile-name").value.trim();
  const phone = document.getElementById("customer-profile-phone").value.trim();
  const saveButton = document.getElementById("customer-profile-save-btn");
  if (!name || !phone) {
    profileFeedback.textContent = "Enter your name and phone number to continue.";
    return;
  }
  saveButton.disabled = true;
  profileFeedback.textContent = "Saving your profile…";
  try {
    await setCustomerProfile(currentUser, { name, phone });
    dashboardFeedback.textContent = "Your profile has been updated.";
    closeModal(profileModal);
  } catch (error) {
    profileFeedback.textContent = error.message || "Unable to save your profile. Please try again.";
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("customer-dashboard-back").addEventListener("click", () => {
  hideCustomerDashboard();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("customer-refresh-orders-btn").addEventListener("click", async () => {
  if (currentUser) await refreshCustomerDashboard(currentUser);
});

document.getElementById("customer-orders").addEventListener("click", (event) => {
  const item = event.target.closest(".customer-order-list-item");
  if (!item) return;
  const booking = customerOrders[Number(item.dataset.orderIndex)];
  if (booking) showCustomerOrderDetails(booking);
});

document.querySelector(".brand").addEventListener("click", () => {
  hideCustomerDashboard();
});

document.getElementById("show-register-btn").addEventListener("click", () => {
  document.getElementById("customer-register-form").classList.remove("hidden");
  document.getElementById("customer-login-form").classList.add("hidden");
  document.getElementById("show-register-btn").classList.add("active");
  document.getElementById("show-login-btn").classList.remove("active");
  showAuthFeedback("");
});

document.getElementById("show-login-btn").addEventListener("click", () => {
  document.getElementById("customer-register-form").classList.add("hidden");
  document.getElementById("customer-login-form").classList.remove("hidden");
  document.getElementById("show-login-btn").classList.add("active");
  document.getElementById("show-register-btn").classList.remove("active");
  showAuthFeedback("");
});

document.getElementById("customer-register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.getElementById("customer-register-name").value.trim();
  const phone = document.getElementById("customer-register-phone").value.trim();
  const email = document.getElementById("customer-register-email").value.trim();
  const password = document.getElementById("customer-register-password").value;
  showAuthFeedback("Creating your account…");
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    currentUser = credential.user;
    customerProfile = { uid: credential.user.uid, name, phone, email: credential.user.email };
    closeModal(accountModal);
    openCustomerDashboardForUser(credential.user);
    void updateProfile(credential.user, { displayName: name }).catch((error) => {
      dashboardFeedback.textContent = error.message || "Your account was created, but the profile name could not be updated.";
    });
    void setCustomerProfile(credential.user, { name, phone }).catch((error) => {
      dashboardFeedback.textContent = error.message || "Your account was created, but the profile could not be saved.";
    });
  } catch (error) {
    showAuthFeedback(formatAuthError(error));
  }
});

document.getElementById("customer-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("customer-login-email").value.trim();
  const password = document.getElementById("customer-login-password").value;
  showAuthFeedback("Signing in…");
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    currentUser = credential.user;
    closeModal(accountModal);
    openCustomerDashboardForUser(credential.user);
  } catch (error) {
    showAuthFeedback(formatAuthError(error));
  }
});

document.getElementById("customer-book-room-btn").addEventListener("click", () => {
  const item = requestedRoom || "Standard";
  requestedRoom = "";
  updateDashboardBookingLabel();
  openBooking(item);
});

document.getElementById("customer-signout-btn").addEventListener("click", async () => {
  try {
    if (currentUser) clearCustomerOrdersCache(currentUser.uid);
    await signOut(auth);
    setAccountView(false);
    requestedRoom = "";
    updateDashboardBookingLabel();
    openModal(accountModal);
    showAuthFeedback("You have signed out.");
  } catch (error) {
    dashboardFeedback.textContent = error.message || "Unable to sign out.";
  }
});

window.addEventListener("customer:booking-request", (event) => {
  const item = event.detail?.item || "General Stay Inquiry";
  const roomBookingItems = new Set([
    "General Stay Inquiry",
    "Hero Stay Reservation",
    "Standard Room",
    "Deluxe Room",
    "Executive Suite",
    "Presidential Suite"
  ]);
  if (roomBookingItems.has(item) || ROOM_RATES[item]) requestRoomFromWebsite(item);
  else showInquiryContact(item);
});

bookingItem.addEventListener("change", updateBookingTotal);
document.getElementById("booking-checkin").addEventListener("change", () => {
  const checkin = document.getElementById("booking-checkin");
  const checkout = document.getElementById("booking-checkout");
  checkout.min = checkin.value;
  if (checkout.value <= checkin.value) {
    const tomorrow = new Date(`${checkin.value}T00:00:00`);
    tomorrow.setDate(tomorrow.getDate() + 1);
    checkout.value = tomorrow.toISOString().slice(0, 10);
  }
  updateBookingTotal();
});
document.getElementById("booking-checkout").addEventListener("change", updateBookingTotal);

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) {
    closeModal(bookingModal);
    openBooking(bookingItem.value);
    return;
  }

  const checkin = document.getElementById("booking-checkin").value;
  const checkout = document.getElementById("booking-checkout").value;
  const name = document.getElementById("booking-name").value.trim();
  const email = document.getElementById("booking-email").value.trim();
  const phone = document.getElementById("booking-phone").value.trim();
  const formFields = [
    ["booking-checkin", checkin ? "" : "Select check-in date."],
    ["booking-checkout", checkout > checkin ? "" : "Check-out must be after check-in."],
    ["booking-name", name ? "" : "Enter your name."],
    ["booking-email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "Enter a valid email."],
    ["booking-phone", phone ? "" : "Enter your phone number."]
  ];
  let valid = true;
  formFields.forEach(([id, message]) => {
    const input = document.getElementById(id);
    input.classList.toggle("invalid", Boolean(message));
    input.parentElement.querySelector(".error-msg").textContent = message;
    if (message) valid = false;
  });
  if (!valid) return;

  const nights = Math.ceil((Date.parse(`${checkout}T00:00:00Z`) - Date.parse(`${checkin}T00:00:00Z`)) / 86400000);
  const roomType = bookingItem.value;
  const ref = makeBookingRef();
  const booking = {
    ref,
    customerId: currentUser.uid,
    customerEmail: currentUser.email,
    customerName: name,
    phoneNumber: phone,
    roomType,
    roomNumber: null,
    paymentMethod: "Awaiting confirmation",
    paymentStatus: "Unpaid",
    bookingStatus: "Pending confirmation",
    amountPaid: 0,
    durationValue: nights,
    durationUnit: "Days",
    checkIn: checkin,
    checkOut: checkout,
    guests: document.getElementById("booking-guests").value,
    amount: (ROOM_RATES[roomType] || ROOM_RATES.Standard) * nights,
    dateKey: checkin,
    createdAt: new Date().toISOString()
  };
  const submitButton = bookingForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  bookingFeedback.textContent = "Submitting your reservation request…";
  try {
    await setCustomerProfile(currentUser, { ...customerProfile, name, phone });
    await setDoc(doc(db, "bookings", ref), {
      ...booking,
      createdAtServer: serverTimestamp()
    });
    bookingFeedback.textContent = `Reservation ${ref} submitted. The hotel will contact you to confirm availability and payment.`;
    bookingForm.reset();
    closeModal(bookingModal);
    setAccountView(true);
    showCustomerDashboard();
    await refreshCustomerDashboard(currentUser);
    dashboardFeedback.textContent = `Reservation ${ref} submitted and awaiting confirmation.`;
  } catch (error) {
    bookingFeedback.textContent = error.message || "Unable to submit your reservation. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});

onAuthStateChanged(auth, (user) => {
  const previousUser = currentUser;
  currentUser = user;
  if (previousUser?.uid !== user?.uid) {
    customerProfile = null;
    customerProfileRevision += 1;
  }
  if (previousUser && previousUser.uid !== user?.uid) {
    clearCustomerOrdersCache(previousUser.uid);
    customerOrders = [];
    document.getElementById("customer-orders").replaceChildren();
    updateOrderSummary([]);
  }
  if (user) {
    setAccountView(true);
  } else {
    customerProfile = null;
    setAccountView(false);
  }
});
