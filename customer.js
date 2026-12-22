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
const authPanel = document.getElementById("customer-auth-panel");
const dashboard = document.getElementById("customer-dashboard");
const authFeedback = document.getElementById("customer-auth-feedback");
const dashboardFeedback = document.getElementById("customer-dashboard-feedback");
const bookingModal = document.getElementById("booking-modal");
const bookingForm = document.getElementById("booking-form");
const bookingItem = document.getElementById("booking-item");
const bookingFeedback = document.getElementById("booking-feedback");
let currentUser = null;
let customerProfile = null;
let requestedRoom = "";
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
  document.getElementById("customer-account-label").textContent = isSignedIn ? "My Dashboard" : "Sign In";
  if (!isSignedIn) {
    hideCustomerDashboard();
  }
}

function showCustomerDashboard() {
  dashboard.classList.remove("hidden");
  document.body.classList.add("customer-dashboard-open");
  window.scrollTo({ top: 0, behavior: "smooth" });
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

function updateBookingTotal() {
  const checkin = document.getElementById("booking-checkin").value;
  const checkout = document.getElementById("booking-checkout").value;
  const days = checkin && checkout
    ? Math.max(1, Math.ceil((Date.parse(`${checkout}T00:00:00Z`) - Date.parse(`${checkin}T00:00:00Z`)) / 86400000))
    : 1;
  const amount = (ROOM_RATES[bookingItem.value] || ROOM_RATES.Standard) * days;
  document.getElementById("booking-total").textContent = `Estimated total: ${formatNaira(amount)} for ${days} night${days === 1 ? "" : "s"}. No payment is taken online.`;
}

async function loadCustomerOrders(user) {
  const orders = document.getElementById("customer-orders");
  orders.innerHTML = '<div class="customer-empty-state" role="status"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><strong>Loading your reservations</strong><p>Please wait while we retrieve your booking details.</p></div>';
  try {
    const ordersQuery = query(collection(db, "bookings"), where("customerId", "==", user.uid));
    const snapshot = await getDocs(ordersQuery);
    const rows = snapshot.docs
      .map((bookingDoc) => bookingDoc.data())
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    updateOrderSummary(rows);

    if (!rows.length) {
      orders.innerHTML = '<div class="customer-empty-state"><i class="fa-solid fa-bed" aria-hidden="true"></i><strong>No reservations yet</strong><p>Your room bookings will appear here once you make a reservation.</p></div>';
      return;
    }

    rows.forEach((booking) => {
      const card = document.createElement("article");
      card.className = "customer-order";
      const details = [
        ["Reference", booking.ref],
        ["Room Type", booking.roomType],
        ["Room Assignment", booking.roomNumber ? `Room ${booking.roomNumber}` : "Awaiting confirmation"],
        ["Dates", `${booking.checkIn} to ${booking.checkOut}`],
        ["Guests", booking.guests || "—"],
        ["Estimated total", formatNaira(booking.amount)],
        ["Payment", booking.paymentStatus || "Unpaid"],
        ["Status", booking.bookingStatus || "Pending confirmation"]
      ];
      details.forEach(([label, value]) => {
        const row = document.createElement("p");
        row.className = "customer-order-row";
        const title = document.createElement("strong");
        title.className = "customer-order-label";
        const text = document.createElement("span");
        text.className = "customer-order-value";
        title.textContent = label;
        text.textContent = value || "—";
        row.append(title, text);
        card.appendChild(row);
      });
      orders.appendChild(card);
    });
  } catch (error) {
    updateOrderSummary([]);
    orders.innerHTML = '<div class="customer-empty-state customer-empty-state-error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><strong>Unable to load your reservations</strong><p>Please check your connection and try again.</p></div>';
    dashboardFeedback.textContent = error.message || "Unable to load your orders.";
  }
}

async function setCustomerProfile(user, profile) {
  customerProfile = {
    name: profile.name || user.displayName || user.email.split("@")[0],
    phone: profile.phone || "",
    email: user.email
  };
  await setDoc(doc(db, "customers", user.uid), {
    ...customerProfile,
    uid: user.uid,
    updatedAt: serverTimestamp()
  }, { merge: true });
  document.getElementById("customer-welcome").textContent = `Welcome, ${customerProfile.name}. Your room reservations are listed below.`;
}

async function refreshCustomerDashboard(user) {
  dashboardFeedback.textContent = "";
  try {
    const profileDoc = await getDoc(doc(db, "customers", user.uid));
    const storedProfile = profileDoc.exists() ? profileDoc.data() : {};
    customerProfile = {
      name: storedProfile.name || user.displayName || user.email.split("@")[0],
      phone: storedProfile.phone || "",
      email: user.email
    };
    document.getElementById("customer-welcome").textContent = `Welcome, ${customerProfile.name}. Your room reservations are listed below.`;
    document.getElementById("customer-dashboard-email").textContent = user.email || "";
    await loadCustomerOrders(user);
  } catch (error) {
    dashboardFeedback.textContent = error.message || "Unable to load your account.";
    document.getElementById("customer-orders").innerHTML = '<p class="form-note">Unable to load your account. Please try again.</p>';
  }
}

function makeBookingRef() {
  const date = new Date();
  const datePart = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `BT-${datePart}-${randomPart}`;
}

document.getElementById("customer-account-btn").addEventListener("click", async () => {
  if (currentUser) {
    setAccountView(true);
    showCustomerDashboard();
    await refreshCustomerDashboard(currentUser);
    return;
  }
  setAccountView(false);
  showAuthFeedback("");
  openModal(accountModal);
});

document.getElementById("customer-dashboard-back").addEventListener("click", () => {
  hideCustomerDashboard();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("customer-refresh-orders-btn").addEventListener("click", async () => {
  if (currentUser) await refreshCustomerDashboard(currentUser);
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
    await updateProfile(credential.user, { displayName: name });
    await setCustomerProfile(credential.user, { name, phone });
    currentUser = credential.user;
    setAccountView(true);
    await refreshCustomerDashboard(credential.user);
    if (requestedRoom) {
      const item = requestedRoom;
      requestedRoom = "";
      closeModal(accountModal);
      openBooking(item);
    } else {
      closeModal(accountModal);
      showCustomerDashboard();
    }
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
    setAccountView(true);
    await refreshCustomerDashboard(credential.user);
    if (requestedRoom) {
      const item = requestedRoom;
      requestedRoom = "";
      closeModal(accountModal);
      openBooking(item);
    } else {
      closeModal(accountModal);
      showCustomerDashboard();
    }
  } catch (error) {
    showAuthFeedback(formatAuthError(error));
  }
});

document.getElementById("customer-book-room-btn").addEventListener("click", () => {
  openBooking("Standard");
});

document.getElementById("customer-signout-btn").addEventListener("click", async () => {
  try {
    await signOut(auth);
    setAccountView(false);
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
  if (roomBookingItems.has(item) || ROOM_RATES[item]) openBooking(item);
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

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (user) {
    setAccountView(true);
    await refreshCustomerDashboard(user);
  } else {
    customerProfile = null;
    setAccountView(false);
  }
});
