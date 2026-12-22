import { Laptop } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useEffect, useState } from "react";

import { navigation } from "../../config/navigation";
import CorestatLogo from "../../LogoFile/CorestatLogo";
import SmoothScroll from "./SmoothScroll";

function SideBar() {
  const [osInfo, setOsInfo] = useState(null);

  useEffect(() => {
    let mounted = true;

    const getOSInfo = async () => {
      try {
        const response = await window.corestat.system.getOS();

        if (mounted && response?.operatingSystem) {
          setOsInfo(response.operatingSystem);
        }
      } catch (error) {
        console.error("Failed to fetch OS information:", error);
      }
    };

    getOSInfo();

    return () => {
      mounted = false;
    };
  }, []);

  // Platform information
  const platform = osInfo?.platform?.toLowerCase() || "";

  const platformLabel =
    {
      linux: "Linux",
      win32: "Windows",
      darwin: "macOS",
    }[platform] || "System";

  // Format distribution name
  const formatDistro = (distro) => {
    if (!distro) return platformLabel;

    return distro
      .replace(/^Microsoft\s+/i, "")
      .replace(/LinuxMint/i, "Linux Mint");
  };

  const distro = formatDistro(osInfo?.distro);

  // OS information
  const release =
    osInfo?.release && osInfo.release.toLowerCase() !== "unknown"
      ? osInfo.release
      : "";

  const codename = osInfo?.codename || "";
  const kernel = osInfo?.kernel || "";
  const build = osInfo?.build || "";
  const hostname = osInfo?.hostname || "Workstation";

  // Architecture
  const architecture = osInfo?.arch || "";

  const architectureLabel =
    {
      x64: "64-bit",
      ia32: "32-bit",
      arm64: "ARM64",
      arm: "ARM",
      armv7l: "ARM",
    }[architecture] ||
    architecture ||
    "—";

  // OS version display
  const osVersion =
    platform === "linux"
      ? [
          release || (build && build !== "rolling" ? build : null),
          codename || null,
          kernel ? `Kernel ${kernel}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Version unavailable"
      : [release, build].filter(Boolean).join(" · ") || "Version unavailable";

  // Footer version label
  const footerVersion =
    release ||
    (platform === "linux" && build === "rolling" ? "Rolling" : build);

  return (
    <aside className="flex h-full w-54 shrink-0 flex-col border-r border-white/[0.07] px-3 py-4">
      {/* Brand */}
      <div className="mb-8 flex items-center gap-3 border-b border-white/[0.07] px-2 pb-2">
        <div>
          <CorestatLogo />
        </div>
      </div>

      {/* Navigation */}
      <SmoothScroll>
        <nav className="flex-1 space-y-6 overflow-y-auto scrollbar-none">
          {navigation.map((section) => (
            <div key={section.title}>
              <p className="mb-2 px-3 text-[9px] font-semibold tracking-[0.2em] text-gray-600">
                {section.title}
              </p>

              <ul className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;

                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === "/"}
                        className={({ isActive }) =>
                          `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] transition-all duration-200 ${
                            isActive
                              ? "bg-lime-400/10 text-lime"
                              : "text-gray-500 hover:bg-white/4 hover:text-white"
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon
                              size={16}
                              strokeWidth={1.8}
                              className={
                                isActive
                                  ? "text-lime"
                                  : "text-gray-500 group-hover:text-white"
                              }
                            />

                            <span className="flex-1">{item.name}</span>

                            {isActive && (
                              <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                            )}
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </SmoothScroll>

      {/* Workstation Footer */}
      <div className="mt-5 border-t border-white/[0.07] pt-4">
        <div className="rounded-lg border border-white/5 bg-white/3 p-3">
          {/* Device Information */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lime-400/10">
              <Laptop size={16} strokeWidth={1.7} className="text-lime" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold text-gray-200">
                {hostname}
              </p>

              <p className="mt-0.5 truncate text-[10px] text-gray-500">
                {distro}
                {footerVersion ? ` · ${footerVersion}` : ""}
              </p>
            </div>
          </div>

          {/* System Details */}
          <div className="mt-3 space-y-2 border-t border-white/6 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-gray-600">
                Platform
              </span>

              <span className="text-[10px] text-gray-400">{platformLabel}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-gray-600">
                Architecture
              </span>

              <span className="font-mono text-[10px] text-gray-400">
                {architectureLabel}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-[9px] font-medium uppercase tracking-[0.12em] text-gray-600">
                Version
              </span>

              <span
                title={osVersion}
                className="truncate text-right font-mono text-[9px] text-gray-500"
              >
                {osVersion}
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default SideBar;
