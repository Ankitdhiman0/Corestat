import React from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import MainLayout from "./layouts/MainLayout";

import Overview from "./pages/Overview";
import Processor from "./pages/Processor";
import Memory from "./pages/Memory";
import Graphics from "./pages/Graphics";
import Storage from "./pages/Storage";
import Network from "./pages/Network";
import Battery from "./pages/Battery";
import Sensors from "./pages/Sensors";
import System from "./pages/System";
import Hardware from "./pages/Hardware";
import OperatingSystem from "./pages/OperatingSystem";
import Display from "./pages/Display";
import Audio from "./pages/Audio";
import Devices from "./pages/Devices";
import Processes from "./pages/Processes";
import Developer from "./pages/Developer";
import Support from "./pages/Support";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/" element={<Overview />} />

          {/* Telemetry */}
          <Route path="/processor" element={<Processor />} />
          <Route path="/memory" element={<Memory />} />
          <Route path="/graphics" element={<Graphics />} />
          <Route path="/storage" element={<Storage />} />
          <Route path="/network" element={<Network />} />
          <Route path="/battery" element={<Battery />} />
          <Route path="/sensors" element={<Sensors />} />

          {/* Hardware */}
          <Route path="/system" element={<System />} />
          <Route path="/hardware" element={<Hardware />} />
          <Route path="/os" element={<OperatingSystem />} />
          <Route path="/display" element={<Display />} />
          <Route path="/audio" element={<Audio />} />
          <Route path="/devices" element={<Devices />} />

          {/* Monitoring */}
          <Route path="/processes" element={<Processes />} />

          {/* Contact */}
          <Route path="/support" element={<Support />} />
          <Route path="/developer" element={<Developer />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
