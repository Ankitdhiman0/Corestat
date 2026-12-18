import {
  LayoutDashboard,
  Cpu,
  MemoryStick,
  HardDrive,
  Monitor,
  Network,
  BatteryFull,
  CircuitBoard,
  Activity,
  List,
  AudioLines,
  Usb,
  Thermometer,
  Laptop,
  Server,
  Settings,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { navigation } from "../../config/navigation";

function SideBar() {
  return (
    <aside className="flex h-full w-54 shrink-0 flex-col border-r border-white/[0.07] px-3 py-4">
      {/* Brand */}
      <div className="mb-8 flex items-center gap-3 border-b border-white/[0.07] px-2 pb-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime text-black">
          <Activity size={22} strokeWidth={2.5} />
        </div>

        <div>
          <h1 className="text-sm font-bold tracking-[0.2em] text-white">
            CORESTAT
          </h1>
          <p className="mt-1 text-[9px] tracking-[0.16em] text-gray-500">
            KNOW YOUR MACHINE.
          </p>
        </div>
      </div>

      {/* Navigation */}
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

      {/* Workstation Footer */}
      <div className="mt-5 border-t border-white/[0.07] pt-4">
        <div className="rounded-lg bg-white/3 p-3">
          <div className="flex items-center justify-between">
            <p className="mt-2 text-xs font-semibold text-white">
              workstation-x86
            </p>
            <p className="mt-1 text-[10px] text-gray-500">x64</p>
          </div>
          <p className="mt-2 text-[10px] text-gray-500">Linux</p>
        </div>
      </div>
    </aside>
  );
}

export default SideBar;
