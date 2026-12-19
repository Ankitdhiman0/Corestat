import React, { useLayoutEffect, useRef } from "react";
import gsap from "gsap";

export default function CorestatLogo({
  size = 52,
  showText = true,
  className = "",
}) {
  const rootRef = useRef(null);
  const svgRef = useRef(null);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const ring = svgRef.current.querySelector(".orbit");
      const core = svgRef.current.querySelector(".core");
      const pulse = svgRef.current.querySelector(".pulse");
      const nodes = svgRef.current.querySelectorAll(".node");
      const glow = svgRef.current.querySelector(".glow");

      gsap.set(ring, {
        transformOrigin: "center",
      });

      const tl = gsap.timeline({
        repeat: -1,
        defaults: { ease: "sine.inOut" },
      });

      // Rotating data ring
      tl.to(
        ring,
        {
          rotation: 360,
          duration: 9,
          ease: "none",
        },
        0,
      );

      // Core processing animation
      tl.to(
        core,
        {
          scale: 1.12,
          duration: 0.8,
          yoyo: true,
          repeat: 1,
        },
        0,
      );

      // Data pulse traveling across the center
      tl.fromTo(
        pulse,
        {
          strokeDashoffset: 100,
          opacity: 0.25,
        },
        {
          strokeDashoffset: 0,
          opacity: 1,
          duration: 1.3,
        },
        0.1,
      );

      tl.to(
        pulse,
        {
          opacity: 0.25,
          duration: 0.7,
        },
        1.4,
      );

      // Activity indicators
      tl.to(
        nodes,
        {
          opacity: 0.25,
          scale: 0.65,
          duration: 0.4,
          stagger: 0.12,
          yoyo: true,
          repeat: 1,
        },
        0.2,
      );

      // Outer glow
      tl.to(
        glow,
        {
          opacity: 0.8,
          scale: 1.08,
          duration: 1,
          yoyo: true,
          repeat: 1,
        },
        0,
      );
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div
      ref={rootRef}
      className={`inline-flex items-center gap-3 ${className}`}
    >
      <svg
        ref={svgRef}
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ overflow: "visible" }}
      >
        <defs>
          <filter id="corestatGlow">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer frame */}
        <rect
          x="9"
          y="9"
          width="82"
          height="82"
          rx="23"
          stroke="#C8FF3D"
          strokeWidth="2"
          strokeOpacity=".2"
        />

        {/* Rotating orbital ring */}
        <g className="orbit">
          <circle
            cx="50"
            cy="50"
            r="34"
            stroke="#C8FF3D"
            strokeWidth="1.5"
            strokeDasharray="4 8"
            opacity=".5"
          />

          <circle
            cx="50"
            cy="16"
            r="3.5"
            fill="#C8FF3D"
            filter="url(#corestatGlow)"
          />

          <circle cx="50" cy="16" r="6" stroke="#C8FF3D" strokeOpacity=".3" />
        </g>

        {/* CPU architecture */}
        <g stroke="#C8FF3D" strokeWidth="2.5" strokeLinecap="round">
          <path d="M37 29V22 M50 29V22 M63 29V22" />
          <path d="M37 71V78 M50 71V78 M63 71V78" />
          <path d="M29 37H22 M29 50H22 M29 63H22" />
          <path d="M71 37H78 M71 50H78 M71 63H78" />
        </g>

        {/* CPU chip */}
        <rect
          x="30"
          y="30"
          width="40"
          height="40"
          rx="10"
          stroke="#C8FF3D"
          strokeWidth="2.5"
          fill="#C8FF3D"
          fillOpacity=".06"
        />

        {/* Inner processing core */}
        <g className="core">
          <rect
            x="39"
            y="39"
            width="22"
            height="22"
            rx="6"
            fill="#C8FF3D"
            fillOpacity=".15"
            stroke="#C8FF3D"
            strokeWidth="1.5"
          />

          <path
            d="M41 51H45L48 45L52 57L55 51H59"
            stroke="#C8FF3D"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Animated data pulse */}
        <path
          className="pulse"
          d="M41 51H45L48 45L52 57L55 51H59"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="100"
          strokeDashoffset="100"
        />

        {/* Activity nodes */}
        <g className="node" fill="#C8FF3D">
          <circle cx="16" cy="50" r="2" />
        </g>
        <g className="node" fill="#C8FF3D">
          <circle cx="84" cy="50" r="2" />
        </g>
        <g className="node" fill="#C8FF3D">
          <circle cx="50" cy="84" r="2" />
        </g>

        {/* Glow */}
        <circle
          className="glow"
          cx="50"
          cy="50"
          r="12"
          fill="#C8FF3D"
          opacity=".08"
          filter="url(#corestatGlow)"
          style={{ transformOrigin: "center" }}
        />
      </svg>

      {showText && (
        <div className="flex flex-col leading-none gap-1">
          <span className="text-[18px] font-bold tracking-[-1px] text-[#F3EFE8]">
            CORE<span className="text-lime">STAT</span>
          </span>
          <div className="flex gap-1 text-[10px] font-display text-mute">
            <span>SYSTEM</span>
            <span>TELEMETRY</span>
          </div>
        </div>
      )}
    </div>
  );
}
