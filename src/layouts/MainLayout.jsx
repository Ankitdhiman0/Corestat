import React, { useEffect, useState } from "react";
import { Outlet } from "react-router-dom";

import SideBar from "../components/global/SideBar";
import Header from "../components/global/Header";

import MainWireframe from "../components/wireframes/MainWireframe";
import SideBarWireframe from "../components/wireframes/SideBarWireframe";
import SmoothScroll from "../components/global/SmoothScroll";

function MainLayout() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const initialize = async () => {
      try {
        const monitoring = window.corestat?.monitoring;

        if (!monitoring) return;

        // Wait until the first system snapshot is available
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

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-none">
          <SmoothScroll>
            <Outlet />
          </SmoothScroll>
        </div>
      </main>
    </div>
  );
}

export default MainLayout;
