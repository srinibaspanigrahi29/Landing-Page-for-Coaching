/**
 * Nexa Impact Solutions — Introduction to Product Management
 * Interactive navigation, scroll reveal animations, and course registration form.
 */

'use strict';

/**
 * Backend integration configuration.
 * - googleFormUrl: Official responder link for Google Forms.
 * - apiEndpoint: Cloudflare Worker registration endpoint.
 */
const REGISTRATION_CONFIG = {
  googleFormUrl:
    'https://docs.google.com/forms/d/e/1FAIpQLSez2R20EgicuLKALHSDa_K7mE_9OAM-jPCQocmvPM0-yhrLIg/viewform?usp=publish-editor',
  apiEndpoint: 'https://nexa-course-registration-api.srinibaspanigrahi29.workers.dev/api/register',
};

document.addEventListener('DOMContentLoaded', () => {
  initStickyHeader();
  initMobileNavigation();
  initActiveSectionTracking();
  initScrollReveal();
  initRegistrationForm();
});

/* ==================== STICKY HEADER ==================== */
function initStickyHeader() {
  const header = document.getElementById('site-header');
  if (!header) return;

  const updateHeaderState = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };

  updateHeaderState();
  window.addEventListener('scroll', updateHeaderState, { passive: true });
}

/* ==================== MOBILE NAVIGATION ==================== */
function initMobileNavigation() {
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  const drawer = document.getElementById('mobile-nav-drawer');
  if (!toggleBtn || !drawer) return;

  const mobileLinks = drawer.querySelectorAll('a');

  const setMenuOpen = (isOpen) => {
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    drawer.hidden = !isOpen;
  };

  toggleBtn.addEventListener('click', () => {
    const currentlyOpen = toggleBtn.getAttribute('aria-expanded') === 'true';
    setMenuOpen(!currentlyOpen);
  });

  mobileLinks.forEach((link) => {
    link.addEventListener('click', () => setMenuOpen(false));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggleBtn.getAttribute('aria-expanded') === 'true') {
      setMenuOpen(false);
      toggleBtn.focus();
    }
  });

  document.addEventListener('click', (event) => {
    const isOpen = toggleBtn.getAttribute('aria-expanded') === 'true';
    if (!isOpen) return;
    if (!drawer.contains(event.target) && !toggleBtn.contains(event.target)) {
      setMenuOpen(false);
    }
  });
}

/* ==================== ACTIVE SECTION TRACKING ==================== */
function initActiveSectionTracking() {
  const navLinks = Array.from(document.querySelectorAll('.primary-nav .nav-link'));
  const sectionIds = navLinks
    .map((link) => link.getAttribute('href'))
    .filter((href) => href && href.startsWith('#'))
    .map((href) => href.slice(1));

  const sections = sectionIds
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if (!sections.length || !('IntersectionObserver' in window)) return;

  const setActiveLink = (activeId) => {
    navLinks.forEach((link) => {
      const targetId = link.getAttribute('href')?.slice(1);
      link.classList.toggle('is-active', targetId === activeId);
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActiveLink(entry.target.id);
        }
      });
    },
    {
      rootMargin: '-35% 0px -55% 0px',
      threshold: 0,
    }
  );

  sections.forEach((section) => observer.observe(section));
}

/* ==================== SCROLL REVEAL ==================== */
function initScrollReveal() {
  const revealElements = document.querySelectorAll('.reveal');
  if (!revealElements.length) return;

  if (!('IntersectionObserver' in window)) {
    revealElements.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    {
      threshold: 0.12,
      rootMargin: '0px 0px -40px 0px',
    }
  );

  revealElements.forEach((el) => revealObserver.observe(el));
}

/* ==================== REGISTRATION FORM ==================== */
function initRegistrationForm() {
  const form = document.getElementById('interest-form');
  const feedbackEl = document.getElementById('form-feedback');
  const submitBtn = document.getElementById('submit-btn');

  if (!form || !feedbackEl || !submitBtn) return;

  let isSubmitting = false;

  const fields = {
    fullName: {
      input: document.getElementById('full-name'),
      errorEl: document.getElementById('error-full-name'),
      validate: (val) => {
        if (!val.trim()) return 'Please enter your full name.';
        if (val.trim().length < 2) return 'Name must be at least 2 characters.';
        return '';
      },
    },
    email: {
      input: document.getElementById('email'),
      errorEl: document.getElementById('error-email'),
      validate: (val) => {
        const trimmed = val.trim();
        if (!trimmed) return 'Please enter your email address.';
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        if (!emailRegex.test(trimmed)) return 'Please enter a valid email address.';
        return '';
      },
    },
    phone: {
      input: document.getElementById('phone'),
      errorEl: document.getElementById('error-phone'),
      validate: (val) => {
        const digitsOnly = val.replace(/\D/g, '');
        if (!val.trim()) return 'Please enter your phone or WhatsApp number.';
        if (digitsOnly.length < 7 || digitsOnly.length > 15) {
          return 'Please enter a valid phone number (7–15 digits).';
        }
        return '';
      },
    },
    background: {
      input: document.getElementById('background'),
      errorEl: document.getElementById('error-background'),
      validate: (val) => {
        if (!val) return 'Please select your current profile or background.';
        return '';
      },
    },
  };

  const goalsInput = document.getElementById('goals');

  const clearFieldError = (fieldKey) => {
    const { input, errorEl } = fields[fieldKey];
    input.classList.remove('is-invalid');
    errorEl.textContent = '';
  };

  const showFieldError = (fieldKey, message) => {
    const { input, errorEl } = fields[fieldKey];
    input.classList.add('is-invalid');
    errorEl.textContent = message;
  };

  const showFeedback = (type, htmlMessage) => {
    feedbackEl.hidden = false;
    feedbackEl.className = `form-feedback is-${type}`;
    feedbackEl.innerHTML = htmlMessage;
  };

  const hideFeedback = () => {
    feedbackEl.hidden = true;
    feedbackEl.className = 'form-feedback';
    feedbackEl.textContent = '';
  };

  // Clear inline errors as the user types/changes input
  Object.keys(fields).forEach((key) => {
    const { input } = fields[key];
    const eventType = input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(eventType, () => {
      clearFieldError(key);
      if (!feedbackEl.hidden && feedbackEl.classList.contains('is-error')) {
        hideFeedback();
      }
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    hideFeedback();

    let firstInvalidInput = null;
    let hasErrors = false;

    Object.keys(fields).forEach((key) => {
      const { input, validate } = fields[key];
      const errorMsg = validate(input.value);
      if (errorMsg) {
        hasErrors = true;
        showFieldError(key, errorMsg);
        if (!firstInvalidInput) firstInvalidInput = input;
      } else {
        clearFieldError(key);
      }
    });

    if (hasErrors) {
      showFeedback(
        'error',
        'Please check the highlighted fields above before submitting your interest.'
      );
      if (firstInvalidInput) firstInvalidInput.focus();
      return;
    }

    const payload = {
      full_name: fields.fullName.input.value.trim(),
      email: fields.email.input.value.trim(),
      phone: fields.phone.input.value.trim(),
      current_profile: fields.background.input.value,
      learning_goals: goalsInput ? goalsInput.value.trim() : '',
    };

    const btnLabel = submitBtn.querySelector('.btn-label');
    const originalLabel = btnLabel ? btnLabel.textContent : 'Submit Interest';
    isSubmitting = true;
    submitBtn.disabled = true;
    if (btnLabel) btnLabel.textContent = 'Submitting...';

    try {
      await submitRegistrationPayload(payload);

      const safeName = escapeHtml(payload.full_name);
      const safeEmail = escapeHtml(payload.email);

      showFeedback(
        'success',
        `<strong>Thank you, ${safeName}!</strong> Your interest for <em>Introduction to Product Management</em> has been recorded for <strong>${safeEmail}</strong>. You can also complete the <a href="${REGISTRATION_CONFIG.googleFormUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;font-weight:600;">official Google Form</a> if you haven't already.`
      );
      form.reset();
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Please try again in a moment.';
      showFeedback(
        'error',
        `We could not submit the form: ${escapeHtml(errorMessage)} You can also register via the <a href="${REGISTRATION_CONFIG.googleFormUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;font-weight:600;">Google Form</a>.`
      );
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      if (btnLabel) btnLabel.textContent = originalLabel;
    }
  });
}

/**
 * Submits a registration to the configured backend. Never report success
 * unless the API confirms that it stored the registration.
 */
async function submitRegistrationPayload(payload) {
  if (!REGISTRATION_CONFIG.apiEndpoint) {
    throw new Error('The registration service has not been configured yet.');
  }

  const response = await fetch(REGISTRATION_CONFIG.apiEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The registration service returned an unreadable response.');
  }

  if (!result || typeof result !== 'object') {
    throw new Error('The registration service returned an invalid response.');
  }

  if (!response.ok) {
    throw new Error(
      typeof result.message === 'string'
        ? result.message
        : `Submission failed with status ${response.status}.`
    );
  }

  if (result.success !== true) {
    throw new Error(
      typeof result.message === 'string'
        ? result.message
        : 'The registration service could not confirm your submission.'
    );
  }

  return result;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
