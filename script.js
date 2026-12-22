/**
 * Commany Babay Tavern and Suites — Interactive Homepage Behaviors
 * - Sticky header shadow & active section highlighting
 * - Responsive hamburger navigation
 * - Scroll reveal animations
 * - Room details, dining menu, legal & reservation inquiry modals
 * - Gallery lightbox preview
 * - Testimonial slider with auto-advance & pause-on-hover
 * - Frontend validation for Contact, Newsletter, and Booking forms
 */

document.addEventListener("DOMContentLoaded", () => {
  // Copyright Year
  const yearEl = document.getElementById("copyright-year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // 1. Sticky Header & Active Link Highlight
  const header = document.querySelector(".site-header");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);

  const onScroll = () => {
    if (header) {
      header.classList.toggle("scrolled", window.scrollY > 24);
    }
    const scrollPos = window.scrollY + 130;
    let currentId = "home";
    sections.forEach((sec) => {
      if (sec.offsetTop <= scrollPos) {
        currentId = sec.id;
      }
    });
    navLinks.forEach((link) => {
      link.classList.toggle("active", link.getAttribute("href") === `#${currentId}`);
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // 2. Mobile Hamburger Menu
  const hamburger = document.getElementById("hamburger-btn");
  const primaryNav = document.getElementById("primary-nav");

  const closeMenu = () => {
    if (!hamburger || !primaryNav) return;
    primaryNav.classList.remove("open");
    hamburger.setAttribute("aria-expanded", "false");
  };

  if (hamburger && primaryNav) {
    hamburger.addEventListener("click", () => {
      const isOpen = primaryNav.classList.toggle("open");
      hamburger.setAttribute("aria-expanded", String(isOpen));
    });
    navLinks.forEach((link) => link.addEventListener("click", closeMenu));
  }

  // 3. Scroll Reveal
  const revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("visible"));
  }

  // Modal Helpers
  const openModal = (modalId) => {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  };

  const closeModal = (modalId) => {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove("open");
    document.body.style.overflow = "";
  };

  document.querySelectorAll("[data-close-modal]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.closeModal));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal.open").forEach((m) => closeModal(m.id));
    }
  });

  // 4. Info Modal Content (About, Rooms, Menu, Legal)
  const infoTitle = document.getElementById("info-modal-title");
  const infoBody = document.getElementById("info-modal-body");

  const showInfoModal = (title, html) => {
    if (!infoTitle || !infoBody) return;
    infoTitle.textContent = title;
    infoBody.innerHTML = html;
    openModal("info-modal");
  };

  const roomDetails = {
    standard: {
      name: "Standard Room",
      summary: "Quiet garden-facing sanctuary with bespoke furnishings and rainfall shower.",
      perks: ["32 m² floorplan", "Queen orthopedic mattress", "Complimentary high-speed Wi-Fi", "24/7 room service eligibility"]
    },
    deluxe: {
      name: "Deluxe Room",
      summary: "Spacious room featuring a private balcony, lounge armchair, and espresso station.",
      perks: ["45 m² floorplan", "King bed & private balcony", "Nespresso machine & minibar", "Evening turndown service"]
    },
    executive: {
      name: "Executive Suite",
      summary: "Designed for executive stays with a separate living parlor and Lodge Club privileges.",
      perks: ["72 m² suite", "Separate living room & desk", "Lodge Club lounge access", "Deep soaking tub"]
    },
    presidential: {
      name: "Presidential Suite",
      summary: "Our signature residence with dining salon, terrace views, and dedicated butler.",
      perks: ["145 m² penthouse layout", "Private butler & chauffeur transfer", "Dining area for up to 8", "Complimentary pressing"]
    }
  };

  document.querySelectorAll(".view-room-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const room = roomDetails[btn.dataset.roomKey];
      if (!room) return;
      const items = room.perks.map((p) => `<li>${p}</li>`).join("");
      showInfoModal(
        room.name,
        `<p>${room.summary}</p><ul class="modal-list">${items}</ul><button type="button" class="btn btn-gold btn-full modal-book-trigger" data-item="${room.name}">Book This Room</button>`
      );
    });
  });

  document.getElementById("about-learn-more-btn")?.addEventListener("click", () => {
    showInfoModal(
      "About Commany Babay Tavern and Suites",
      `<p>Find us at 32 Shell Location Road, Mgbuoba, Port Harcourt, Rivers State.</p><ul class="modal-list"><li><a href="tel:+2348012169351">08012169351</a></li><li><a href="tel:+2348053662734">08053662734</a></li><li><a href="mailto:babaytavernsuite@gmail.com">babaytavernsuite@gmail.com</a></li></ul>`
    );
  });

  document.getElementById("view-menu-btn")?.addEventListener("click", () => {
    showInfoModal(
      "Signature Dining Menu (Sample)",
      `
      <div class="menu-item-row"><strong>Herb-Crusted Sea Bass</strong><span>$38</span></div>
      <div class="menu-item-row"><strong>Charred Ribeye &amp; Truffle Jus</strong><span>$46</span></div>
      <div class="menu-item-row"><strong>Heirloom Burrata &amp; Fig Salad</strong><span>$19</span></div>
      <div class="menu-item-row"><strong>Dark Chocolate Valrhona Tart</strong><span>$15</span></div>
      <p class="form-note" style="margin-top:0.8rem;">Editable placeholder menu — dietary adaptations available upon request.</p>
      `
    );
  });

  const legalCopy = {
    privacy: "<p>Placeholder Privacy Policy: Guest data submitted through inquiries is used strictly to respond to stay requests and is never sold to third parties.</p>",
    terms: "<p>Placeholder Terms &amp; Conditions: Room rates, seasonal offers, and cancellation windows are confirmed in writing prior to arrival.</p>"
  };

  document.querySelectorAll(".legal-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.legal;
      showInfoModal(key === "privacy" ? "Privacy Policy" : "Terms & Conditions", legalCopy[key] || "");
    });
  });

  // 5. Booking Modal
  const openBookingWithItem = (itemName) => {
    window.dispatchEvent(new CustomEvent("customer:booking-request", {
      detail: { item: itemName || "General Stay Inquiry" }
    }));
  };

  document.querySelectorAll(".open-booking-btn").forEach((btn) => {
    btn.addEventListener("click", () => openBookingWithItem(btn.dataset.bookingItem));
  });

  infoBody?.addEventListener("click", (e) => {
    const trigger = e.target.closest(".modal-book-trigger");
    if (trigger) {
      closeModal("info-modal");
      openBookingWithItem(trigger.dataset.item);
    }
  });

  // 6. Gallery Lightbox
  const lightboxModal = document.getElementById("lightbox-modal");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxCaption = document.getElementById("lightbox-caption");

  document.querySelectorAll(".gallery-item").forEach((item) => {
    item.addEventListener("click", () => {
      if (!lightboxImg || !lightboxCaption) return;
      lightboxImg.src = item.dataset.src || "";
      lightboxImg.alt = item.dataset.caption || "Gallery preview";
      lightboxCaption.textContent = item.dataset.caption || "";
      openModal("lightbox-modal");
    });
  });

  // 7. Testimonials Slider
  const sliderShell = document.getElementById("testimonial-slider");
  const track = document.getElementById("slider-track");
  const dotsWrap = document.getElementById("slider-dots");
  const slides = track ? Array.from(track.children) : [];
  let currentSlide = 0;
  let autoTimer = null;

  const renderDots = () => {
    if (!dotsWrap) return;
    dotsWrap.innerHTML = "";
    slides.forEach((_, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "slider-dot";
      dot.setAttribute("role", "tab");
      dot.setAttribute("aria-label", `Go to testimonial ${idx + 1}`);
      dot.setAttribute("aria-selected", String(idx === currentSlide));
      dot.addEventListener("click", () => goToSlide(idx));
      dotsWrap.appendChild(dot);
    });
  };

  const goToSlide = (idx) => {
    if (!track || !slides.length) return;
    currentSlide = (idx + slides.length) % slides.length;
    track.style.transform = `translateX(-${currentSlide * 100}%)`;
    renderDots();
  };

  const startAuto = () => {
    stopAuto();
    autoTimer = window.setInterval(() => goToSlide(currentSlide + 1), 5500);
  };
  const stopAuto = () => {
    if (autoTimer) window.clearInterval(autoTimer);
  };

  if (slides.length) {
    renderDots();
    startAuto();
    document.getElementById("prev-slide")?.addEventListener("click", () => {
      goToSlide(currentSlide - 1);
      startAuto();
    });
    document.getElementById("next-slide")?.addEventListener("click", () => {
      goToSlide(currentSlide + 1);
      startAuto();
    });
    sliderShell?.addEventListener("mouseenter", stopAuto);
    sliderShell?.addEventListener("mouseleave", startAuto);
  }

  // 8. Frontend Form Validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const setFieldError = (input, message) => {
    input.classList.toggle("invalid", Boolean(message));
    const errEl = input.parentElement?.querySelector(".error-msg");
    if (errEl) errEl.textContent = message;
  };

  const contactForm = document.getElementById("contact-form");
  contactForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("contact-name");
    const email = document.getElementById("contact-email");
    const subject = document.getElementById("contact-subject");
    const message = document.getElementById("contact-message");
    const feedback = document.getElementById("contact-feedback");

    let valid = true;
    if (!name.value.trim()) { setFieldError(name, "Please enter your name."); valid = false; } else setFieldError(name, "");
    if (!emailRegex.test(email.value.trim())) { setFieldError(email, "Please enter a valid email."); valid = false; } else setFieldError(email, "");
    if (!subject.value.trim()) { setFieldError(subject, "Please enter a subject."); valid = false; } else setFieldError(subject, "");
    if (message.value.trim().length < 10) { setFieldError(message, "Message must be at least 10 characters."); valid = false; } else setFieldError(message, "");

    if (valid && feedback) {
      feedback.textContent = "Validated locally. Connect a backend mail endpoint to send inquiries live.";
      contactForm.reset();
    }
  });

  const newsletterForm = document.getElementById("newsletter-form");
  newsletterForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("newsletter-email");
    const feedback = document.getElementById("newsletter-feedback");
    if (!input || !feedback) return;

    if (!emailRegex.test(input.value.trim())) {
      feedback.textContent = "Please enter a valid email address to subscribe.";
      input.focus();
      return;
    }
    feedback.textContent = "Subscription validated locally. Connect your email marketing API to save subscribers.";
    newsletterForm.reset();
  });

});