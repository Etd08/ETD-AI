(() => {
    const canvas = document.getElementById("etd-particles-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    let enabled = true;
    let targetCount = 24;
    let tailLength = 14;
    let particles = [];

    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    let lastMouseX = mouseX;
    let lastMouseY = mouseY;
    let lastMoveTime = 0;

    let hoveredBtn = null;
    let hoveredLogo = null;
    let activeInput = null;
    let lastTypeTime = 0;

    let velX = 0;
    let velY = 0;
    let scrollTarget = null;
    let lastScrollTime = 0;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener("resize", resize);
    resize();

    function createParticle(i) {
        return {
            x: mouseX,
            y: mouseY,
            vx: 0,
            vy: 0,
            size: 2.2 + (i % 3) * 0.9,
            angle: (Math.PI * 2 * i) / Math.max(1, targetCount),
            speed: 0.02 + (i % 5) * 0.006,
            radius: 14 + (i % 4) * 7,
            alpha: 0.32 + (i % 4) * 0.045, // <= 0.50 (50% max transparency)
            bx: Math.random(),
            by: Math.random(),
            phase: i / Math.max(1, targetCount)
        };
    }

    function syncParticleCount() {
        while (particles.length < targetCount) {
            particles.push(createParticle(particles.length));
        }
        if (particles.length > targetCount) {
            particles.length = targetCount;
        }
        particles.forEach((p, idx) => {
            p.phase = idx / Math.max(1, targetCount);
        });
    }
    syncParticleCount();

    window.addEventListener("mousemove", (e) => {
        velX = e.clientX - mouseX;
        velY = e.clientY - mouseY;
        mouseX = e.clientX;
        mouseY = e.clientY;
        lastMoveTime = performance.now();

        const logo = e.target.closest("#etd-interactive-logo");
        hoveredLogo = logo || null;
        const btn = !logo ? e.target.closest("button, .quick-card, .sidebar-item, .chat-history-item") : null;
        hoveredBtn = btn || null;
    });

    document.addEventListener("scroll", (e) => {
        const el = e.target;
        if (!el || !el.getBoundingClientRect) return;
        const rect = el.getBoundingClientRect();
        const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
        const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
        scrollTarget = {
            x: rect.right - 4,
            y: rect.top + 14 + ratio * Math.max(10, rect.height - 28)
        };
        lastScrollTime = performance.now();
    }, true);

    document.addEventListener("focusin", (e) => {
        if (e.target.matches("textarea, input[type='text']")) {
            activeInput = e.target;
        }
    });

    document.addEventListener("focusout", (e) => {
        if (e.target === activeInput) {
            activeInput = null;
        }
    });

    document.addEventListener("input", (e) => {
        if (e.target.matches("textarea, input[type='text']")) {
            activeInput = e.target;
            lastTypeTime = performance.now();
        }
    });

    function getPerimeterPoint(rect, t) {
        const w = rect.width;
        const h = rect.height;
        const perim = 2 * (w + h);
        let d = (t % 1) * perim;
        if (d < w) return { x: rect.left + d, y: rect.top };
        d -= w;
        if (d < h) return { x: rect.right, y: rect.top + d };
        d -= h;
        if (d < w) return { x: rect.right - d, y: rect.bottom };
        d -= w;
        return { x: rect.left, y: rect.bottom - d };
    }

    function animate(now) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (!enabled) {
            requestAnimationFrame(animate);
            return;
        }

        const style = getComputedStyle(document.body);
        const primary = style.getPropertyValue("--accent-primary").trim() || "#ff1e6c";
        const secondary = style.getPropertyValue("--accent-secondary").trim() || "#00f0ff";

        const isMoving = (now - lastMoveTime) < 140 && (Math.hypot(mouseX - lastMouseX, mouseY - lastMouseY) > 1.5);
        lastMouseX = mouseX;
        lastMouseY = mouseY;

        const isScrolling = scrollTarget && (now - lastScrollTime) < 420;
        const isTyping = !isScrolling && activeInput && document.activeElement === activeInput && (now - lastTypeTime) < 2500;
        const inputRect = isTyping ? activeInput.getBoundingClientRect() : null;
        const logoRect = (!isScrolling && !isTyping && hoveredLogo) ? hoveredLogo.getBoundingClientRect() : null;
        const btnRect = (!isScrolling && !isTyping && !logoRect && hoveredBtn) ? hoveredBtn.getBoundingClientRect() : null;

        particles.forEach((p, i) => {
            let tx = mouseX;
            let ty = mouseY;
            let lerp = 0.16;

            if (isScrolling) {
                // Go to the scrollbar thumb while scrolling
                tx = scrollTarget.x + Math.sin(now * 0.01 + i) * 3;
                ty = scrollTarget.y + Math.cos(now * 0.01 + i) * 10;
                lerp = 0.25;
            } else if (inputRect) {
                // Uniformly orbit along the input box border while typing
                const t = (p.phase + now * 0.00025) % 1;
                const pt = getPerimeterPoint(inputRect, t);
                tx = pt.x;
                ty = pt.y;
                lerp = 0.22;
            } else if (logoRect) {
                // Move around the interactive ETD logo in a random/orbital pattern
                p.angle += p.speed * 1.4;
                const cx = logoRect.left + logoRect.width / 2;
                const cy = logoRect.top + logoRect.height / 2;
                const rx = logoRect.width * 0.72 + Math.sin(now * 0.003 + i) * 10;
                const ry = logoRect.height * 0.72 + Math.cos(now * 0.0025 + i) * 10;
                tx = cx + Math.cos(p.angle) * rx;
                ty = cy + Math.sin(p.angle * 1.2) * ry;
                lerp = 0.12;
            } else if (btnRect) {
                // Spread across the hovered button only
                tx = btnRect.left + p.bx * btnRect.width + Math.sin(now * 0.002 + i) * 3;
                ty = btnRect.top + p.by * btnRect.height + Math.cos(now * 0.002 + i) * 3;
                lerp = 0.14;
            } else if (isMoving) {
                // Advanced spring-chain curved tail: bends, rotates, and whips organically along cursor motion
                const stiffness = Math.max(0.14, 0.42 - (tailLength / 40) * 0.22);
                const lead = i === 0 ? { x: mouseX, y: mouseY } : particles[i - 1];
                const dx = lead.x - p.x;
                const dy = lead.y - p.y;
                const d = Math.hypot(dx, dy) || 1;
                const perpX = -dy / d;
                const perpY = dx / d;

                // Subtle rotating wave & curl scaled by tail index
                const tRatio = i / Math.max(1, targetCount);
                const gap = Math.max(1.8, (tailLength / 14) * 5.2);
                const wave = Math.sin(now * 0.012 - i * 0.55) * (2.5 + tRatio * (tailLength * 0.65));
                const swirl = Math.cos(now * 0.008 + i * 0.7) * (1.2 + tRatio * 3.5);

                if (i === 0) {
                    tx = mouseX;
                    ty = mouseY;
                    lerp = 0.48;
                } else {
                    tx = lead.x - (dx / d) * gap + perpX * wave + (dy / d) * swirl * 0.25;
                    ty = lead.y - (dy / d) * gap + perpY * wave - (dx / d) * swirl * 0.25;
                    lerp = Math.max(0.12, stiffness + (1 - tRatio) * 0.14);
                }
            } else {
                // Static cursor: wander/orbit randomly under the arrow
                p.angle += p.speed;
                tx = mouseX + Math.cos(p.angle) * p.radius;
                ty = mouseY + Math.sin(p.angle * 1.3) * p.radius;
                lerp = 0.1;
            }

            p.x += (tx - p.x) * lerp;
            p.y += (ty - p.y) * lerp;

            const tRatioDraw = i / Math.max(1, targetCount);
            const drawSize = isMoving ? Math.max(1.2, p.size * (1.25 - tRatioDraw * 0.7)) : p.size;
            const drawAlpha = isMoving ? Math.min(0.5, p.alpha * (1.15 - tRatioDraw * 0.65)) : Math.min(0.5, p.alpha);

            ctx.save();
            ctx.globalAlpha = drawAlpha;
            ctx.fillStyle = i % 2 === 0 ? primary : secondary;
            ctx.shadowColor = ctx.fillStyle;
            ctx.shadowBlur = isMoving ? 10 * (1 - tRatioDraw * 0.5) : 8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, drawSize, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });

        requestAnimationFrame(animate);
    }

    requestAnimationFrame(animate);

    window.ETDParticles = {
        configure({ enabled: isEnabled, count, tail }) {
            if (typeof isEnabled === "boolean") enabled = isEnabled;
            if (typeof tail === "number" && tail >= 0 && tail <= 60) tailLength = tail;
            if (typeof count === "number" && count >= 4 && count <= 80) {
                targetCount = count;
                syncParticleCount();
            }
        }
    };
})();
