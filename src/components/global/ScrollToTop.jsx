import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

export default function ScrollToTop({ scrollRef }) {
  const location = useLocation();

  useLayoutEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;

    if (el.__lenis) {
      el.__lenis.resize();
      el.__lenis.scrollTo(0, { immediate: true, force: true });
    }

    el.scrollTo({
      top: 0,
      left: 0,
      behavior: "instant",
    });
  }, [location.pathname, location.search, location.key, scrollRef]);

  return null;
}
