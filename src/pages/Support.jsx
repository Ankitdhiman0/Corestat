import { useState } from "react";
import {
  LifeBuoy,
  Bug,
  Lightbulb,
  MessageCircle,
  CircleHelp,
  Send,
  ChevronDown,
  Search,
  ShieldCheck,
  Cpu,
  HardDrive,
  Wifi,
  AlertCircle,
  CheckCircle2,
  FileText,
  Info,
} from "lucide-react";

import { submitForm } from "../utils/email";

const categories = [
  {
    id: "bug",
    title: "Report a bug",
    description: "Report unexpected behavior or errors",
    icon: Bug,
  },
  {
    id: "suggestion",
    title: "Feature request",
    description: "Suggest improvements or new features",
    icon: Lightbulb,
  },
  {
    id: "question",
    title: "General question",
    description: "Ask something about Corestat",
    icon: CircleHelp,
  },
  {
    id: "feedback",
    title: "Feedback",
    description: "Share your experience with Corestat",
    icon: MessageCircle,
  },
];

const troubleshooting = [
  {
    icon: Cpu,
    title: "Incorrect CPU information",
    description: "Check processor specifications and monitoring data.",
  },
  {
    icon: HardDrive,
    title: "Storage information missing",
    description: "Troubleshoot unavailable disks or partitions.",
  },
  {
    icon: Wifi,
    title: "Network information issues",
    description: "Check network interfaces and connection statistics.",
  },
  {
    icon: ShieldCheck,
    title: "Permission-related issues",
    description: "Understand hardware access and system permissions.",
  },
];

const faqs = [
  {
    question: "What is Corestat?",
    answer:
      "Corestat is a desktop system information and resource monitoring application. It provides hardware specifications and real-time information about CPU, memory, storage, network, graphics, and other system components.",
  },
  {
    question: "Which operating systems are supported?",
    answer:
      "Corestat is designed for Linux and Windows. Hardware information and monitoring availability can vary depending on the operating system and supported system interfaces.",
  },
  {
    question: "Why is some hardware information unavailable?",
    answer:
      "Some hardware components do not expose all information through standard system interfaces. Driver availability, hardware support, and operating system permissions can also affect the information displayed.",
  },
  {
    question: "How do I report a problem?",
    answer:
      "Select Report a bug in the contact form. Include a clear description, what you expected to happen, what actually happened, and the steps required to reproduce the issue.",
  },
  {
    question: "How can I suggest a feature?",
    answer:
      "Select Feature request and describe your idea, how it would work, and why it would be useful. Suggestions help identify opportunities to improve Corestat.",
  },
  {
    question: "Does Corestat monitor my system continuously?",
    answer:
      "Monitoring features collect system information while the application is running. The availability and frequency of updates depend on the individual monitoring service.",
  },
  {
    question: "What should I include when reporting an issue?",
    answer:
      "Include your operating system, Corestat version if available, affected component, error messages, and steps to reproduce the problem. Avoid sharing sensitive information.",
  },
];

const initialForm = {
  name: "",
  email: "",
  subject: "",
  message: "",
};

function Support() {
  const [category, setCategory] = useState("bug");
  const [form, setForm] = useState(initialForm);

  const [search, setSearch] = useState("");
  const [activeFaq, setActiveFaq] = useState(0);

  const [status, setStatus] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedCategory = categories.find((item) => item.id === category);

  const filteredFaqs = faqs.filter(
    (faq) =>
      faq.question.toLowerCase().includes(search.toLowerCase()) ||
      faq.answer.toLowerCase().includes(search.toLowerCase()),
  );

  const updateForm = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setStatus(null);
  };

  const handleCategoryChange = (id) => {
    setCategory(id);
    setStatus(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    setIsSubmitting(true);
    setStatus(null);

    try {
      const result = await submitForm({
        ...form,
        category: selectedCategory.title,
      });

      if (result.success) {
        setStatus({
          type: "success",
          message: result.message,
        });

        setForm(initialForm);
      } else {
        setStatus({
          type: "error",
          message: result.message,
        });
      }
    } catch (error) {
      console.error("Support submission error:", error);

      setStatus({
        type: "error",
        message: "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto scrollbar-none px-7 py-6">
      <div className="mx-auto max-w-6xl space-y-7">
        {/* Header */}
        <section>
          <div className="mb-2 flex items-center gap-2">
            <LifeBuoy size={15} className="text-lime" />

            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-lime">
              Support Center
            </span>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-fg">
                How can we help?
              </h2>

              <p className="mt-1 max-w-xl text-[12px] leading-5 text-mute">
                Need assistance with Corestat? Report an issue, share feedback,
                or find answers to common questions.
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/2.5 px-3 py-2">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-40" />
                <span className="relative h-2 w-2 rounded-full bg-lime" />
              </span>

              <span className="text-[10px] text-gray-400">
                Support available
              </span>
            </div>
          </div>
        </section>

        {/* Support Categories */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mute">
              Choose a support topic
            </h3>

            <span className="text-[10px] text-subtle">Select one category</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {categories.map((item) => {
              const Icon = item.icon;
              const active = category === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleCategoryChange(item.id)}
                  className={`group flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all duration-200 ${
                    active
                      ? "border-lime-400/30 bg-lime-400/[0.07]"
                      : "border-white/[0.07] bg-white/2 hover:border-white/[0.14] hover:bg-white/4"
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? "bg-lime-400/15 text-lime"
                        : "bg-white/5 text-gray-500 group-hover:text-gray-300"
                    }`}
                  >
                    <Icon size={17} strokeWidth={1.8} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[11px] font-semibold ${
                        active ? "text-lime" : "text-gray-200"
                      }`}
                    >
                      {item.title}
                    </p>

                    <p className="mt-1 text-[10px] text-mute">
                      {item.description}
                    </p>
                  </div>

                  {active && (
                    <CheckCircle2 size={14} className="shrink-0 text-lime" />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Contact and Support Resources */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.45fr_0.85fr]">
          {/* Contact Form */}
          <section className="rounded-xl border border-white/[0.07] bg-white/2 p-5 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <MessageCircle size={16} className="text-lime" />

                  <h3 className="text-[13px] font-semibold text-fg">
                    Contact support
                  </h3>
                </div>

                <p className="mt-1 text-[11px] text-mute">
                  Send us your message and we'll look into it.
                </p>
              </div>

              <span className="rounded-md border border-white/[0.07] bg-white/3 px-2 py-1 text-[9px] text-gray-500">
                {selectedCategory?.title}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Honeypot spam protection */}
              <input
                type="checkbox"
                name="botcheck"
                className="hidden"
                tabIndex={-1}
                autoComplete="off"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[10px] font-medium text-gray-400">
                    Your name
                  </label>

                  <input
                    required
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    value={form.name}
                    onChange={(e) => updateForm("name", e.target.value)}
                    placeholder="Enter your name"
                    className="h-10 w-full rounded-lg border border-white/8 bg-[#101011] px-3 text-[11px] text-gray-200 outline-none placeholder:text-gray-600 focus:border-lime-400/40"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[10px] font-medium text-gray-400">
                    Email address
                  </label>

                  <input
                    required
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={form.email}
                    onChange={(e) => updateForm("email", e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-lg border border-white/8 bg-[#101011] px-3 text-[11px] text-gray-200 outline-none placeholder:text-gray-600 focus:border-lime-400/40"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[10px] font-medium text-gray-400">
                  Subject
                </label>

                <input
                  required
                  type="text"
                  maxLength={150}
                  value={form.subject}
                  onChange={(e) => updateForm("subject", e.target.value)}
                  placeholder="Briefly describe your issue or suggestion"
                  className="h-10 w-full rounded-lg border border-white/8 bg-[#101011] px-3 text-[11px] text-gray-200 outline-none placeholder:text-gray-600 focus:border-lime-400/40"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[10px] font-medium text-gray-400">
                    Message
                  </label>

                  <span className="text-[9px] text-gray-600">
                    {form.message.length}/2000
                  </span>
                </div>

                <textarea
                  required
                  rows={6}
                  minLength={10}
                  maxLength={2000}
                  value={form.message}
                  onChange={(e) => updateForm("message", e.target.value)}
                  placeholder={
                    category === "bug"
                      ? "Describe what happened, what you expected, and the steps to reproduce the issue..."
                      : category === "suggestion"
                        ? "Describe your idea and how it could improve Corestat..."
                        : "Write your message here..."
                  }
                  className="w-full resize-y rounded-lg border border-white/8 bg-[#101011] px-3 py-3 text-[11px] leading-5 text-gray-200 outline-none placeholder:text-gray-600 focus:border-lime-400/40"
                />
              </div>

              {/* Submission Status */}
              {status && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`flex items-start gap-2 rounded-lg border p-3 ${
                    status.type === "success"
                      ? "border-lime-400/20 bg-lime-400/5"
                      : "border-red-400/20 bg-red-400/5"
                  }`}
                >
                  {status.type === "success" ? (
                    <CheckCircle2
                      size={15}
                      className="mt-0.5 shrink-0 text-lime-400"
                    />
                  ) : (
                    <AlertCircle
                      size={15}
                      className="mt-0.5 shrink-0 text-red-400"
                    />
                  )}

                  <p
                    className={`text-[10px] leading-4 ${
                      status.type === "success"
                        ? "text-lime-200/80"
                        : "text-red-200/80"
                    }`}
                  >
                    {status.message}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/6 pt-4">
                <p className="max-w-55 text-[9px] leading-4 text-gray-600">
                  Avoid sharing passwords or other sensitive information.
                </p>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 rounded-lg bg-lime-400 px-4 py-2.5 text-[11px] font-semibold text-black transition-all hover:bg-lime-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? "Sending..." : "Send message"}

                  {isSubmitting ? (
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-black/30 border-t-black" />
                  ) : (
                    <Send size={13} />
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* Support Information */}
          <div className="space-y-4">
            {/* Reporting Guidelines */}
            <section className="rounded-xl border border-white/[0.07] bg-white/2 p-5">
              <div className="mb-4 flex items-center gap-2">
                <FileText size={16} className="text-lime" />

                <h3 className="text-[12px] font-semibold text-fg">
                  Reporting guidelines
                </h3>
              </div>

              <p className="mb-4 text-[10px] leading-5 text-mute">
                Help us understand your issue faster by including:
              </p>

              <div className="space-y-3">
                {[
                  "Operating system and version",
                  "Affected hardware or component",
                  "Steps to reproduce the issue",
                  "Expected and actual behavior",
                  "Relevant error messages",
                ].map((item, index) => (
                  <div key={item} className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/5 font-mono text-[9px] text-gray-500">
                      0{index + 1}
                    </span>

                    <span className="pt-0.5 text-[10px] text-gray-400">
                      {item}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Troubleshooting */}
            <section className="rounded-xl border border-white/[0.07] bg-white/2 p-5">
              <div className="mb-4 flex items-center gap-2">
                <ShieldCheck size={16} className="text-lime" />

                <h3 className="text-[12px] font-semibold text-fg">
                  Troubleshooting
                </h3>
              </div>

              <div className="space-y-3">
                {troubleshooting.map((item) => {
                  const Icon = item.icon;

                  return (
                    <div key={item.title} className="flex gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/4 text-gray-500">
                        <Icon size={15} />
                      </div>

                      <div>
                        <p className="text-[10px] font-medium text-gray-300">
                          {item.title}
                        </p>

                        <p className="mt-0.5 text-[9px] leading-4 text-gray-600">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Information */}
            <section className="flex gap-3 rounded-xl border border-lime-400/15 bg-lime-400/[0.035] p-4">
              <Info size={15} className="mt-0.5 shrink-0 text-lime" />

              <p className="text-[10px] leading-5 text-gray-400">
                Corestat is designed for Linux and Windows. Some hardware
                monitoring features may vary depending on your system and
                hardware support.
              </p>
            </section>
          </div>
        </div>

        {/* FAQ */}
        <section className="pb-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <CircleHelp size={15} className="text-lime" />

                <h3 className="text-[13px] font-semibold text-fg">
                  Frequently asked questions
                </h3>
              </div>

              <p className="text-[10px] text-mute">
                Answers to common questions about Corestat.
              </p>
            </div>

            <div className="relative w-full sm:w-56">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600"
              />

              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setActiveFaq(0);
                }}
                placeholder="Search questions..."
                className="h-9 w-full rounded-lg border border-white/[0.07] bg-white/2 pl-9 pr-3 text-[10px] text-gray-300 outline-none placeholder:text-gray-600 focus:border-lime-400/30"
              />
            </div>
          </div>

          <div className="space-y-2">
            {filteredFaqs.map((faq, index) => {
              const isOpen = activeFaq === index;

              return (
                <div
                  key={faq.question}
                  className={`rounded-lg border transition-colors ${
                    isOpen ? "border-white/12 bg-white/2.5" : "border-white/6"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveFaq(isOpen ? -1 : index)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        isOpen ? "text-lime" : "text-gray-300"
                      }`}
                    >
                      {faq.question}
                    </span>

                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-gray-500 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-lime" : ""
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="border-t border-white/5 px-4 py-3">
                      <p className="max-w-3xl text-[11px] leading-6 text-gray-500">
                        {faq.answer}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}

            {filteredFaqs.length === 0 && (
              <div className="rounded-lg border border-white/6 py-8 text-center">
                <Search size={20} className="mx-auto mb-2 text-gray-600" />

                <p className="text-[11px] text-gray-400">
                  No matching questions found.
                </p>

                <p className="mt-1 text-[10px] text-gray-600">
                  Try a different search term.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/6 py-4">
          <p className="text-[10px] text-gray-600">
            Need assistance? Submit a support request above.
          </p>

          <p className="font-mono text-[9px] text-gray-700">
            CORESTAT · SUPPORT CENTER
          </p>
        </footer>
      </div>
    </div>
  );
}

export default Support;
