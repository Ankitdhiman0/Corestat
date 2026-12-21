import { forwardRef, useEffect, useRef } from "react";
import Lenis from "lenis";

const SCROLLABLE_OVERFLOW = new Set(["auto", "scroll", "overlay"]);

function findScrollableChild(target, boundary, deltaY = 0, deltaX = 0) {
  let el = target instanceof Element ? target : target?.parentElement;

  while (el && el !== boundary) {
    if (
      el.hasAttribute("data-lenis-prevent") ||
      el.hasAttribute("data-lenis-prevent-wheel")
    ) {
      return el;
    }

    const style = window.getComputedStyle(el);
    const canScrollY =
      SCROLLABLE_OVERFLOW.has(style.overflowY) &&
      el.scrollHeight > el.clientHeight + 1;
    const canScrollX =
      SCROLLABLE_OVERFLOW.has(style.overflowX) &&
      el.scrollWidth > el.clientWidth + 1;

    if (canScrollY || canScrollX) {
      if (deltaY === 0 && deltaX === 0) {
        return el;
      }

      const containY =
        style.overscrollBehaviorY === "contain" ||
        style.overscrollBehaviorY === "none";
      const containX =
        style.overscrollBehaviorX === "contain" ||
        style.overscrollBehaviorX === "none";

      const isHorizontalIntent = Math.abs(deltaX) > Math.abs(deltaY);

      if (isHorizontalIntent && canScrollX) {
        const atLeft = el.scrollLeft <= 0;
        const atRight = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
        if (containX || (deltaX < 0 && !atLeft) || (deltaX > 0 && !atRight)) {
          return el;
        }
      } else if (canScrollY) {
        const atTop = el.scrollTop <= 0;
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
        if (containY || (deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) {
          return el;
        }
      }
    }

    el = el.parentElement;
  }

  return null;
}

const SmoothScroll = forwardRef(function SmoothScroll(
  { children, className = "" },
  forwardedRef,
) {
  const wrapperRef = useRef(null);
  const contentRef = useRef(null);

  const setWrapperRef = (node) => {
    wrapperRef.current = node;
    if (typeof forwardedRef === "function") {
      forwardedRef(node);
    } else if (forwardedRef) {
      forwardedRef.current = node;
    }
  };

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const content = contentRef.current;

    if (!wrapper || !content) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    if (reducedMotion.matches) return;

    const handleWheelCapture = (event) => {
      const scrollableChild = findScrollableChild(
        event.target,
        wrapper,
        event.deltaY,
        event.deltaX,
      );

      if (scrollableChild) {
        event.stopPropagation();
      }
    };

    wrapper.addEventListener("wheel", handleWheelCapture, {
      capture: true,
      passive: true,
    });

    const lenis = new Lenis({
      wrapper,
      content,
      lerp: 0.16,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.2,
      orientation: "vertical",
      gestureOrientation: "vertical",
      autoResize: true,
      prevent: (node) => Boolean(findScrollableChild(node, wrapper)),
    });

    wrapper.__lenis = lenis;

    let animationFrame;

    function raf(time) {
      lenis.raf(time);
      animationFrame = requestAnimationFrame(raf);
    }

    animationFrame = requestAnimationFrame(raf);

    return () => {
      delete wrapper.__lenis;
      wrapper.removeEventListener("wheel", handleWheelCapture, {
        capture: true,
      });
      cancelAnimationFrame(animationFrame);
      lenis.destroy();
    };
  }, []);

  return (
    <div
      ref={setWrapperRef}
      style={{
        scrollBehavior: "auto",
        overflowAnchor: "none",
        overscrollBehavior: "none",
      }}
      className={`h-full overflow-y-auto overflow-x-hidden ${className}`}
    >
      <div
        ref={contentRef}
        style={{ overflowAnchor: "none" }}
        className="min-h-full"
      >
        {children}
      </div>
    </div>
  );
});

export default SmoothScroll;
