/* =====================================================================================
   T ZERONE — CREDITS MODAL CONTROLLER
   Handles opening/closing the Credits popup, auto-fitting on small screens, and
   integrating cleanly with the site's back-stack & body scroll-lock without races.
===================================================================================== */
(function () {
    "use strict";

    let fitTicking = false;

    function autoFitCreditModal() {
        fitTicking = false;
        const overlay = document.getElementById("credit-modal-overlay");
        const fit = document.getElementById("credit-fit");
        if (!overlay || !fit || overlay.classList.contains("hidden")) return;

        fit.style.transform = "none";
        const cs = getComputedStyle(overlay);
        const availW = overlay.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
        const availH = overlay.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
        const w = fit.offsetWidth;
        const h = fit.offsetHeight;
        if (!w || !h) return;

        const scale = Math.min(1, availW / w, availH / h);
        fit.style.transform = scale < 1 ? `scale(${scale})` : "none";
    }

    function queueAutoFit() {
        if (!fitTicking) {
            fitTicking = true;
            requestAnimationFrame(autoFitCreditModal);
        }
    }

    window.openCreditModal = function () {
        const overlay = document.getElementById("credit-modal-overlay");
        if (!overlay || !overlay.classList.contains("hidden")) return;

        if (typeof currentNavLayer === "function" && typeof pushNavLayer === "function") {
            if (currentNavLayer() !== "credit-modal") {
                pushNavLayer("credit-modal");
            }
        }

        if (typeof lockBodyScroll === "function") {
            lockBodyScroll();
        }
        overlay.classList.remove("hidden");
        queueAutoFit();
    };

    window.closeCreditModal = function () {
        const overlay = document.getElementById("credit-modal-overlay");
        if (!overlay || overlay.classList.contains("hidden")) return;

        if (typeof unlockBodyScroll === "function") {
            unlockBodyScroll();
        }
        overlay.classList.add("hidden");
    };

    window.dismissCreditModal = function () {
        const overlay = document.getElementById("credit-modal-overlay");
        if (!overlay || overlay.classList.contains("hidden")) return;

        window.closeCreditModal();
        if (typeof currentNavLayer === "function" && typeof goBackOneNavLayer === "function" && currentNavLayer() === "credit-modal") {
            goBackOneNavLayer();
        }
    };

    window.handleCreditOverlayClick = function (e) {
        if (e.target && e.target.id === "credit-modal-overlay") {
            window.dismissCreditModal();
        }
    };

    window.addEventListener("resize", queueAutoFit, { passive: true });
    window.addEventListener("orientationchange", queueAutoFit, { passive: true });
    window.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
            const overlay = document.getElementById("credit-modal-overlay");
            if (overlay && !overlay.classList.contains("hidden")) {
                window.dismissCreditModal();
            }
        }
    });
})();
