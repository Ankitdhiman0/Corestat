import React, { useEffect, useState, useRef } from "react";
import { Outlet } from "react-router-dom";

import SideBar from "../components/global/SideBar";
import Header from "../components/global/Header";

import MainWireframe from "../components/wireframes/MainWireframe";
import SideBarWireframe from "../components/wireframes/SideBarWireframe";
import SmoothScroll from "../components/global/SmoothScroll";
import ScrollToTop from "../components/global/ScrollToTop";

function MainLayout() {
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef(null);

  useEffect(() => {
    let mounted = true;

    const initialize = async () => {
      try {
        const monitoring = window.corestat?.monitoring;

        if (!monitoring) return;

        const snapshot = await monitoring.getSnapshot();

        if (mounted && snapshot) {
          setLoading(false);
        }
      } catch (error) {
        console.error("Application initialization failed:", error);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initialize();

    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen w-screen overflow-hidden bg-bg text-fg">
        <SideBarWireframe />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <MainWireframe />
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-bg text-fg">
      <SideBar />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header />

        <div className="min-h-0 flex-1 overflow-hidden">
          <ScrollToTop scrollRef={scrollRef} />

          <SmoothScroll ref={scrollRef} className="scrollbar-none">
            <Outlet />
          </SmoothScroll>
        </div>
      </main>
    </div>
  );
}

export default MainLayout;
