/**
 * Sakamoto Loyalty Rewards — Interactive Logic
 * Mobile-first | Accessible | Responsive-aware
 */

document.addEventListener('DOMContentLoaded', () => {

    /* ══════════════════════════════════════════
       1. MOBILE MENU — with overlay & keyboard
       ══════════════════════════════════════════ */
    const menuBtn  = document.getElementById('mobile-menu-btn');
    const navMenu  = document.getElementById('nav-menu');
    const overlay  = document.getElementById('nav-overlay');

    function openMenu() {
        menuBtn.classList.add('open');
        navMenu.classList.add('active');
        overlay.classList.add('active');
        menuBtn.setAttribute('aria-expanded', 'true');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden'; // prevent body scroll
    }

    function closeMenu() {
        menuBtn.classList.remove('open');
        navMenu.classList.remove('active');
        overlay.classList.remove('active');
        menuBtn.setAttribute('aria-expanded', 'false');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    if (menuBtn && navMenu) {
        // Click toggle
        menuBtn.addEventListener('click', () => {
            navMenu.classList.contains('active') ? closeMenu() : openMenu();
        });

        // Keyboard: Enter / Space
        menuBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navMenu.classList.contains('active') ? closeMenu() : openMenu();
            }
        });

        // Close when a nav link is clicked
        navMenu.querySelectorAll('a').forEach(link => {
            link.addEventListener('click', closeMenu);
        });
    }

    // Close menu when overlay is clicked
    if (overlay) overlay.addEventListener('click', closeMenu);

    // Close menu on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMenu();
    });

    // Close menu if viewport becomes wide enough (desktop)
    const mqDesktop = window.matchMedia('(min-width: 769px)');
    mqDesktop.addEventListener('change', (e) => {
        if (e.matches) closeMenu();
    });


    /* ══════════════════════════════════════════
       2. SMOOTH SCROLL (offset for sticky nav)
       ══════════════════════════════════════════ */
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (!targetId || targetId === '#') return;

            const targetEl = document.querySelector(targetId);
            if (!targetEl) return;

            e.preventDefault();
            const navHeight = document.querySelector('.navbar')?.offsetHeight ?? 0;
            const top = targetEl.getBoundingClientRect().top + window.scrollY - navHeight - 8;
            window.scrollTo({ top, behavior: 'smooth' });
        });
    });


    /* ══════════════════════════════════════════
       ══════════════════════════════════════════ */
    /* ══════════════════════════════════════════
       4. FAQ ACCORDION
       ══════════════════════════════════════════ */
    const faqItems = document.querySelectorAll('.faq-item');

    faqItems.forEach(item => {
        const header = item.querySelector('.faq-header');
        if (!header) return;

        // Make header keyboard accessible
        header.setAttribute('role', 'button');
        header.setAttribute('tabindex', '0');

        const toggle = () => {
            const isActive = item.classList.contains('active');
            // Close all
            faqItems.forEach(faq => faq.classList.remove('active'));
            // Open if was closed
            if (!isActive) item.classList.add('active');
        };

        header.addEventListener('click', toggle);
        header.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
        });
    });


    /* ══════════════════════════════════════════
       5. SCROLL FADE-IN + COUNTER ANIMATION
       ══════════════════════════════════════════ */
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;

            entry.target.classList.add('visible');

            // Animate any counters inside the element
            entry.target.querySelectorAll('.counter:not(.animated)').forEach(animateCounter);

            observer.unobserve(entry.target); // animate once
        });
    }, { rootMargin: '-40px 0px', threshold: 0.1 });

    document.querySelectorAll('.fade-in').forEach(el => observer.observe(el));

    function animateCounter(el) {
        el.classList.add('animated');
        const target   = parseInt(el.getAttribute('data-target'), 10) || 0;
        const duration = 1800;

        if (target === 0) { el.textContent = 0; return; }

        const step     = Math.ceil(target / (duration / 20));
        let current    = 0;

        const timer = setInterval(() => {
            current = Math.min(current + step, target);
            el.textContent = current;
            if (current >= target) clearInterval(timer);
        }, 20);
    }


    /* ══════════════════════════════════════════
       6. WELCOME TOASTS
       ══════════════════════════════════════════ */
    const toastContainer = document.getElementById('toast-container');
    const toasts = [
        '✓ Welcome to Sakamoto Loyalty Rewards',
        '✓ Earn points with every purchase',
        '✓ Redeem rewards anytime',
    ];

    function showToast(msg) {
        if (!toastContainer) return;
        const el = document.createElement('div');
        el.className = 'toast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.textContent = msg;
        toastContainer.appendChild(el);

        requestAnimationFrame(() => {
            requestAnimationFrame(() => el.classList.add('show'));
        });

        setTimeout(() => {
            el.classList.remove('show');
            setTimeout(() => el.remove(), 500);
        }, 3000);
    }

    // Stagger toasts on load
    toasts.forEach((msg, i) => setTimeout(() => showToast(msg), 1000 + i * 3200));


    /* ══════════════════════════════════════════
       7. NAVBAR SCROLL SHADOW
       ══════════════════════════════════════════ */
    const navbar = document.querySelector('.navbar');
    if (navbar) {
        const onScroll = () => {
            navbar.style.boxShadow = window.scrollY > 10
                ? '0 2px 16px rgba(0,0,0,.08)'
                : '';
        };
        window.addEventListener('scroll', onScroll, { passive: true });
    }


    /* ══════════════════════════════════════════
       8. ACTIVE NAV LINK HIGHLIGHT ON SCROLL
       ══════════════════════════════════════════ */
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.nav-menu ul a[href^="#"]');

    if (sections.length && navLinks.length) {
        const sectionObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const id = entry.target.getAttribute('id');
                    navLinks.forEach(link => {
                        link.classList.toggle('nav-active', link.getAttribute('href') === `#${id}`);
                    });
                }
            });
        }, {
            rootMargin: '-30% 0px -60% 0px',
            threshold: 0
        });

        sections.forEach(section => sectionObserver.observe(section));
    }


    /* ══════════════════════════════════════════
       9. BACK-TO-TOP BUTTON
       ══════════════════════════════════════════ */
    const backToTop = document.createElement('button');
    backToTop.id = 'back-to-top';
    backToTop.setAttribute('aria-label', 'Back to top');
    backToTop.innerHTML = '↑';
    document.body.appendChild(backToTop);

    window.addEventListener('scroll', () => {
        backToTop.classList.toggle('visible', window.scrollY > 400);
    }, { passive: true });

    backToTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

});
