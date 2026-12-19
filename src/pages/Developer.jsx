import { useEffect, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Mail,
  MapPin,
  Star,
  Globe,
} from "lucide-react";

import MainWireframe from "../components/wireframes/MainWireframe";

const developer = {
  name: "Ankit Dhiman",
  role: "Full Stack Web Developer",
  location: "Haryana, India",
  timezone: "Asia/Kolkata",
  email: "ankitdhiman4567@gmail.com",
  bio: "I'm a Full-Stack Developer specializing in the MERN stack. I enjoy building responsive web applications, developing REST APIs, working with databases, and turning ideas into practical digital experiences.",
  extendedBio:
    "I created Corestat to keep essential developer workflows focused, fast, and uncluttered. Across both frontend interfaces and backend services, I care about clear structure, predictable state, and maintainable code.",
  portfolio: "https://ankitt.is-a.dev/",
  github: "https://github.com/Ankitdhiman0",
  linkedin: "https://www.linkedin.com/in/ankit-dhiman-976a372a4",
};

function formatIndiaTime(date) {
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: developer.timezone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })
    .format(date)
    .toUpperCase()} IST`;
}

function buildVCard() {
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N:Dhiman;Ankit;;;",
    `FN:${developer.name}`,
    `TITLE:${developer.role}`,
    `ADR;TYPE=HOME:;;${developer.location};;;`,
    `EMAIL;TYPE=INTERNET:${developer.email}`,
    `URL:${developer.portfolio}`,
    `NOTE:Creator of Corestat. GitHub: ${developer.github}`,
    "END:VCARD",
  ].join("\r\n");
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "absolute";
  textarea.style.left = "-9999px";

  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
}

function Developer() {
  const [isLoading, setIsLoading] = useState(true);
  const [localTime, setLocalTime] = useState(() => formatIndiaTime(new Date()));
  const [emailCopied, setEmailCopied] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 600);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setLocalTime(formatIndiaTime(new Date()));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const handleCopyEmail = async () => {
    try {
      await copyText(developer.email);
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 2200);
    } catch (error) {
      console.error("Unable to copy email:", error);
    }
  };

  if (isLoading) {
    return <MainWireframe />;
  }

  return (
    <div
      id="dev-top"
      className="h-full overflow-y-auto p-5 scrollbar-none sm:p-7"
    >
      <div className="mx-auto max-w-full space-y-10">
        {/* Page Header */}
        <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-fg">
              Meet the Developer.
            </h2>

            <p className="mt-1 max-w-xl text-xs leading-5 text-mute sm:text-[13px]">
              The person behind Corestat — explore my work, focus areas, and
              ways to connect.
            </p>
          </div>

          <p className="shrink-0 font-mono text-[11px] tabular-nums text-gray-400">
            {localTime}
          </p>
        </section>

        {/* Developer Hero Card */}
        <section className="relative overflow-hidden rounded-2xl border border-white/8 bg-panel p-6 sm:p-8">
          <div className="relative space-y-6">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-lime-400/25 bg-lime-400/8">
                <span className="font-display text-2xl font-bold tracking-tight text-lime">
                  AD
                </span>
              </div>

              <div>
                <h3 className="font-display text-2xl font-semibold text-fg sm:text-3xl">
                  {developer.name}
                </h3>

                <p className="mt-0.5 text-xs font-medium text-lime sm:text-sm">
                  {developer.role}
                </p>
              </div>
            </div>

            <div className="max-w-2xl space-y-2.5 text-xs leading-6 text-gray-300 sm:text-[13px]">
              <p>{developer.bio}</p>
              <p className="text-mute">{developer.extendedBio}</p>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.07] pt-5 text-xs text-gray-400">
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={13} className="text-gray-500" />
                {developer.location}
              </span>

              <span
                className="hidden text-white/15 sm:inline"
                aria-hidden="true"
              >
                ·
              </span>

              <a
                href={`mailto:${developer.email}`}
                className="inline-flex items-center gap-1.5 transition-colors hover:text-lime"
              >
                <Mail size={13} className="text-gray-500" />
                {developer.email}
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={developer.portfolio}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-lime-400 px-4 py-2.5 text-xs font-semibold text-black transition-colors hover:bg-lime-300"
              >
                Visit Portfolio
                <ArrowUpRight size={13} />
              </a>

              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/3 px-4 py-2.5 text-xs font-medium text-gray-200 transition-colors hover:border-white/20 hover:text-white"
              >
                {emailCopied ? (
                  <>
                    <Check size={13} className="text-lime" />
                    <span className="text-lime">Email Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} />
                    Copy Email
                  </>
                )}
              </button>

              <a
                href={developer.github}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 w-auto items-center justify-center rounded-lg border border-white/10 bg-white/3 px-4 text-gray-300 transition-colors hover:border-lime-400/40 hover:text-lime"
              >
                GitHub
              </a>

              <a
                href={developer.linkedin}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 w-auto items-center justify-center rounded-lg border border-white/10 bg-white/3 px-4 text-gray-300 transition-colors hover:border-lime-400/40 hover:text-lime"
              >
                LinkedIn
              </a>
            </div>
          </div>
        </section>

        {/* GitHub Support */}
        <section className="relative overflow-hidden rounded-2xl border border-lime-400/20 bg-lime-400/4 p-6 sm:p-7">
          <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-lime-400/[0.07] blur-3xl" />

          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-lime-400/25 bg-lime-400/10 text-lime">
                <Star size={19} />
              </div>

              <div>
                <h3 className="font-display text-base font-semibold text-fg">
                  Enjoying Corestat?
                </h3>

                <p className="mt-1 max-w-lg text-xs leading-5 text-gray-400">
                  If you find Corestat useful, consider supporting its
                  development by visiting GitHub and giving the project a star.
                  Your support means a lot!
                </p>
              </div>
            </div>

            <a
              href={developer.github}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-lime-400/30 bg-lime-400/10 px-4 py-2.5 text-xs font-semibold text-lime transition-colors hover:bg-lime-400/20"
            >
              Star on GitHub
              <ArrowUpRight size={13} />
            </a>
          </div>
        </section>

        {/* Portfolio CTA */}
        <section className="flex flex-col gap-4 rounded-xl border border-white/[0.07] bg-panel p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-fg">
              Want to know more about my work?
            </h3>

            <p className="mt-0.5 text-xs text-mute">
              Visit my personal portfolio to explore more projects and links.
            </p>
          </div>

          <a
            href={developer.portfolio}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-lime transition-colors hover:text-lime-300"
          >
            <Globe size={13} />
            ankitt.is-a.dev
            <ArrowUpRight size={12} />
          </a>
        </section>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/6 py-4 text-xs">
          <p className="text-gray-500">
            Designed and developed by {developer.name}.
          </p>

          <div className="flex items-center gap-4 text-gray-400">
            <a
              href={developer.github}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-lime"
            >
              GitHub
            </a>

            <a
              href={developer.linkedin}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-lime"
            >
              LinkedIn
            </a>

            <a
              href="#dev-top"
              className="inline-flex items-center gap-1 text-gray-500 transition-colors hover:text-fg"
            >
              Top
              <ArrowUp size={12} />
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default Developer;
