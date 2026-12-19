import { useEffect, useRef } from "react";
import Lenis from "lenis";

function SmoothScroll({ children, className = "" }) {
  const wrapperRef = useRef(null);
  const contentRef = useRef(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const content = contentRef.current;

    if (!wrapper || !content) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    if (reducedMotion.matches) return;

    const lenis = new Lenis({
      wrapper,
      content,
      duration: 1.1,
      lerp: 0.09,
      smoothWheel: true,
      wheelMultiplier: 0.85,
      touchMultiplier: 1.2,
      orientation: "vertical",
      gestureOrientation: "vertical",
    });

    let animationFrame;

    function raf(time) {
      lenis.raf(time);
      animationFrame = requestAnimationFrame(raf);
    }

    animationFrame = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(animationFrame);
      lenis.destroy();
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      className={`h-full overflow-y-auto overflow-x-hidden ${className}`}
    >
      <div ref={contentRef} className="min-h-full">
        {children}
      </div>
    </div>
  );
}

export default SmoothScroll;
