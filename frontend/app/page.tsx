"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";

/* ─────────────────────────────────────────────────────────────
   Dukaan Saathi — Landing Page  (route: /)
   Chat+Khata UI lives at /app
───────────────────────────────────────────────────────────── */

/* ── Auto-cycling demo exchanges ─────────────────────────── */
const DEMO_EXCHANGES = [
  { user: "Ramesh ko ₹200 udhaar diya", bot: "Ho gaya! Ramesh ko ₹200 udhaar note kar liya. 📒", tag: "Udhaar" },
  { user: "500g sugar becha ₹40 mein", bot: "Sale log ho gayi! Sugar ₹40 — aaj ki bikri mein add. ✓", tag: "Sale" },
  { user: "Aaj ka summary batao", bot: "Aaj 6 sale, kul ₹240. Udhaar baaki: Ramesh ₹700. 📊", tag: "Summary" },
];

export default function LandingPage() {
  const [loaded, setLoaded] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [demoIdx, setDemoIdx] = useState(0);
  const [demoPhase, setDemoPhase] = useState<"user" | "bot">("user");
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setLoaded(true), 80);
    return () => clearTimeout(t);
  }, []);

  // Auto-cycle demo exchanges
  useEffect(() => {
    const interval = setInterval(() => {
      setDemoPhase(p => {
        if (p === "user") return "bot";
        setDemoIdx(i => (i + 1) % DEMO_EXCHANGES.length);
        return "user";
      });
    }, 2200);
    return () => clearInterval(interval);
  }, []);

  const toggleFaq = useCallback((i: number) => {
    setOpenFaq(prev => (prev === i ? null : i));
  }, []);

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: "#0f0a04", minHeight: "100dvh" }}>

      {/* ── Translucent Header ─────────────────────────────────── */}
      <header style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 50,
        padding: "0 2rem", height: "60px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        background: "rgba(10,6,2,0.45)",
        backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(255,255,255,0.07)",
      }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: "10px", textDecoration: "none" }}>
          <div style={{
            width: 36, height: 36, borderRadius: 9,
            background: "linear-gradient(145deg, #1a3a2a, #0f2218)",
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            boxShadow: "0 0 14px rgba(34,197,94,0.35), inset 0 1px 0 rgba(34,197,94,0.15)",
            border: "1px solid rgba(34,197,94,0.25)",
          }}>
            <DukaanLogoMark />
          </div>
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
            <span style={{ fontSize: "1.05rem", fontWeight: 800, color: "#fdf8f0", letterSpacing: "0.01em", fontFamily: "var(--font-devanagari), sans-serif" }}>
              दुकान साथी
            </span>
            <span style={{ fontSize: "0.62rem", color: "rgba(253,248,240,0.42)", letterSpacing: "0.03em", marginTop: "1px" }}>
              Aapka AI Dukaan Saathi
            </span>
          </div>
        </Link>

        <nav style={{ display: "flex", alignItems: "center", gap: "2rem" }} className="hide-mobile">
          {[
            { label: "Khaasiyat", href: "#features" },
            { label: "Kaise Kaam Karta Hai", href: "#how-it-works" },
            { label: "Hamare Baare Mein", href: "#about" },
          ].map(({ label, href }) => (
            <a key={label} href={href} style={{ color: "rgba(253,248,240,0.6)", fontSize: "0.82rem", textDecoration: "none", transition: "color 0.15s", whiteSpace: "nowrap" }}
              onMouseEnter={e => (e.currentTarget.style.color = "#fdf8f0")}
              onMouseLeave={e => (e.currentTarget.style.color = "rgba(253,248,240,0.6)")}>
              {label}
            </a>
          ))}
        </nav>

        <Link href="/app" style={{
          padding: "7px 18px", borderRadius: "999px",
          background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.4)",
          color: "#4ade80", fontSize: "0.82rem", fontWeight: 600,
          textDecoration: "none", transition: "all 0.2s",
        }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(34,197,94,0.28)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(34,197,94,0.7)"; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(34,197,94,0.15)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(34,197,94,0.4)"; }}>
          Open the App
        </Link>
      </header>

      {/* ══════════════════════════════════════════════════════════
          HERO
      ══════════════════════════════════════════════════════════ */}
      <section style={{ position: "relative", width: "100%", height: "100dvh", overflow: "hidden" }}>

        {/* Hero background */}
        <div style={{
          position: "absolute", inset: 0,
          backgroundImage: "url('/kirana-hero.jpg')",
          backgroundSize: "cover", backgroundPosition: "center right",
          transform: loaded ? "scale(1)" : "scale(1.04)",
          transition: "transform 1.6s cubic-bezier(0.25,0.46,0.45,0.94)",
        }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to right, rgba(8,5,2,0.92) 0%, rgba(8,5,2,0.75) 38%, rgba(8,5,2,0.3) 60%, rgba(8,5,2,0.15) 100%)" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(8,5,2,0.88) 0%, transparent 40%)" }} />

        {/* ── Left: Headline + CTA ─────────────────────────────── */}
        <div style={{
          position: "absolute", top: "50%", left: "0",
          transform: "translateY(calc(-50% + 30px))",
          padding: "0 clamp(1.5rem, 6vw, 5rem)",
          maxWidth: "clamp(320px, 52vw, 600px)",
          opacity: loaded ? 1 : 0,
          transition: "opacity 0.9s ease 0.2s",
        }}>
          {/* Eyebrow */}
          <div style={{
            display: "inline-flex", alignItems: "center", gap: "6px",
            background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.3)",
            borderRadius: "999px", padding: "4px 14px", marginBottom: "1.25rem",
          }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", display: "inline-block", boxShadow: "0 0 6px #22c55e" }} />
            <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "#4ade80", letterSpacing: "0.04em" }}>
              Awaaz se karo — AI Voice Assistant
            </span>
          </div>

          {/* Headline */}
          <h1 style={{
            fontSize: "clamp(1.45rem, 3.2vw, 2.3rem)", fontWeight: 800,
            lineHeight: 1.2, color: "#fdf8f0", letterSpacing: "-0.02em", margin: "0 0 0.85rem 0",
          }}>
            Aapka Apna{" "}
            <span style={{ color: "#22c55e", textShadow: "0 0 30px rgba(34,197,94,0.4)" }}>
              AI Voice<br />Assistant,
            </span>{" "}
            Jo Samjhe<br />Aapki Har Zaroorat
          </h1>

          {/* Subline */}
          <p style={{
            fontSize: "clamp(0.875rem, 1.6vw, 1rem)", color: "rgba(253,248,240,0.62)",
            lineHeight: 1.65, margin: "0 0 2rem 0", maxWidth: "440px",
          }}>
            Sales, udhaar, customer balances aur roz ka hisaab —{" "}mic dabakar apni awaaz mein poochhiye.
          </p>

          {/* CTA */}
          <Link href="/app" style={{ display: "inline-block", marginBottom: "0.875rem", textDecoration: "none" }}>
            <button style={{
              display: "flex", alignItems: "center", gap: "10px",
              padding: "14px 28px", borderRadius: "999px",
              background: "linear-gradient(135deg, #22c55e, #16a34a)",
              border: "none", color: "#fff", fontSize: "1rem", fontWeight: 700, cursor: "pointer",
              boxShadow: "0 4px 24px rgba(34,197,94,0.45)",
              transition: "transform 0.2s, box-shadow 0.2s",
            }}
              onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 8px 32px rgba(34,197,94,0.55), 0 0 0 4px rgba(34,197,94,0.15)"; }}
              onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 4px 24px rgba(34,197,94,0.45)"; }}
            >
              <MicIcon color="#fff" size={18} /> Awaaz Se Baat Karo
            </button>
          </Link>
          <p style={{ fontSize: "0.8rem", color: "rgba(253,248,240,0.38)", margin: 0 }}>
            Bol kar poochiye — main hoon aapka Dukaan Saathi. 🙏
          </p>
        </div>

        {/* ── Live Demo Widget ─────────────────────────────────── */}
        <div style={{
          position: "absolute",
          bottom: "clamp(120px, 22%, 200px)",
          right: "clamp(1rem, 4vw, 3rem)",
          width: "clamp(240px, 28vw, 320px)",
          opacity: loaded ? 1 : 0,
          transition: "opacity 0.9s ease 0.8s",
        }}>
          <div style={{
            background: "rgba(10,8,4,0.85)",
            backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)",
            border: "1px solid rgba(34,197,94,0.2)",
            borderRadius: "16px", padding: "14px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(34,197,94,0.08)",
          }}>
            {/* Widget header */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                <span style={{
                  width: 7, height: 7, borderRadius: "50%", background: "#22c55e",
                  display: "inline-block",
                  boxShadow: "0 0 6px #22c55e",
                  animation: "recPulse 1.5s ease-in-out infinite",
                }} />
                <span style={{ fontSize: "0.65rem", fontWeight: 700, color: "#22c55e", letterSpacing: "0.1em" }}>EXAMPLE</span>
              </div>
              <div style={{ flex: 1 }} />
              <span style={{
                fontSize: "0.6rem", color: "rgba(253,248,240,0.35)",
                background: "rgba(34,197,94,0.08)", padding: "2px 7px",
                borderRadius: "999px", border: "1px solid rgba(34,197,94,0.15)",
              }}>
                {DEMO_EXCHANGES[demoIdx].tag}
              </span>
            </div>

            {/* User bubble */}
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
              <div style={{
                background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.25)",
                borderRadius: "12px 12px 2px 12px",
                padding: "7px 11px", maxWidth: "85%",
              }}>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "#fdf8f0", lineHeight: 1.4 }}>
                  {DEMO_EXCHANGES[demoIdx].user}
                </p>
              </div>
            </div>

            {/* Bot bubble */}
            <div style={{ display: "flex", justifyContent: "flex-start" }}>
              <div style={{
                background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: "12px 12px 12px 2px",
                padding: "7px 11px", maxWidth: "85%",
                opacity: demoPhase === "bot" ? 1 : 0.3,
                transition: "opacity 0.4s ease",
              }}>
                {demoPhase === "bot" ? (
                  <p style={{ margin: 0, fontSize: "0.78rem", color: "rgba(253,248,240,0.8)", lineHeight: 1.4 }}>
                    {DEMO_EXCHANGES[demoIdx].bot}
                  </p>
                ) : (
                  <div style={{ display: "flex", gap: "3px", alignItems: "center", padding: "2px 0" }}>
                    {[0, 0.2, 0.4].map(d => (
                      <span key={d} style={{
                        width: 5, height: 5, borderRadius: "50%",
                        background: "#22c55e", display: "inline-block",
                        animation: `typingDot 1.2s ease-in-out ${d}s infinite`,
                      }} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Pulsing Mic (center-hero) ─────────────────────────── */}
        <Link href="/app" style={{ textDecoration: "none" }}>
          <div style={{
            position: "absolute",
            bottom: "clamp(100px, 18%, 160px)", left: "50%",
            transform: "translateX(-50%)",
            display: "flex", flexDirection: "column", alignItems: "center", gap: "10px",
            opacity: loaded ? 1 : 0,
            transition: "opacity 0.9s ease 0.6s",
            cursor: "pointer",
          }}
            onMouseEnter={() => setMicActive(true)}
            onMouseLeave={() => setMicActive(false)}
          >
            <div style={{ position: "relative", width: 88, height: 88 }}>
              {[1, 2, 3].map(i => (
                <div key={i} style={{
                  position: "absolute", inset: 0, borderRadius: "50%",
                  border: "1.5px solid rgba(34,197,94,0.5)",
                  animation: `micRipple 2.4s ease-out ${i * 0.55}s infinite`,
                }} />
              ))}
              <div style={{
                position: "absolute", inset: 0, borderRadius: "50%",
                background: micActive ? "linear-gradient(135deg, #22c55e, #15803d)" : "rgba(15,10,4,0.7)",
                border: "2px solid rgba(34,197,94,0.7)", backdropFilter: "blur(8px)",
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "all 0.25s ease",
                boxShadow: micActive ? "0 0 32px rgba(34,197,94,0.6)" : "0 0 16px rgba(34,197,94,0.25)",
              }}>
                <MicIcon color={micActive ? "#fff" : "#4ade80"} size={28} />
              </div>
            </div>
            <p style={{ margin: 0, fontSize: "0.8rem", fontWeight: 600, color: "#4ade80" }}>
              {micActive ? "App kholkar mic dabaiye" : "Tap to open"}
            </p>
          </div>
        </Link>

        {/* ── Feature strip ─────────────────────────────────────── */}
        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "rgba(8,5,2,0.8)", backdropFilter: "blur(16px)",
          borderTop: "1px solid rgba(255,255,255,0.07)", padding: "1rem 2rem",
        }}>
          <div style={{
            maxWidth: "1100px", margin: "0 auto",
            display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.5rem",
          }}>
            {STRIP_FEATURES.map((f, i) => (
              <FeatureStrip key={i} {...f} delay={i * 0.08} loaded={loaded} />
            ))}
          </div>
        </div>

        <style>{`
          @keyframes micRipple { 0% { transform: scale(1); opacity: 0.7; } 100% { transform: scale(2.2); opacity: 0; } }
          @keyframes recPulse  { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
          @keyframes typingDot { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-4px); } }
          .hide-mobile { display: flex; }
          @media (max-width: 640px) { .hide-mobile { display: none !important; } }
        `}</style>
      </section>

      {/* ══════════════════════════════════════════════════════════
          FEATURES
      ══════════════════════════════════════════════════════════ */}
      <section id="features" style={{
        background: "#0d0906",
        padding: "clamp(4rem, 8vw, 7rem) clamp(1.5rem, 6vw, 5rem)",
        borderTop: "1px solid rgba(255,255,255,0.06)",
      }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "3.5rem" }}>
            <span style={{ display: "inline-block", fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", color: "#22c55e", textTransform: "uppercase", marginBottom: "0.75rem" }}>
              Khaasiyat
            </span>
            <h2 style={{ fontSize: "clamp(1.6rem, 3.5vw, 2.4rem)", fontWeight: 800, color: "#fdf8f0", letterSpacing: "-0.02em", margin: 0, lineHeight: 1.2 }}>
              Kya karta hai <span style={{ color: "#22c55e", fontFamily: "var(--font-devanagari), sans-serif" }}>दुकान साथी?</span>
            </h2>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.5rem" }}>
            {FEATURE_CARDS.map((card, i) => (
              <FeatureCard key={i} card={card} />
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════
          STORY SECTION — "Boliye, Dekhiye"
          Floating result cards + story beats with mini mockups
      ══════════════════════════════════════════════════════════ */}
      <section id="demo" style={{
        background: "#0a0703",
        padding: "clamp(4rem, 8vw, 7rem) clamp(1.5rem, 6vw, 5rem)",
        borderTop: "1px solid rgba(255,255,255,0.06)",
        overflow: "hidden",
      }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "4rem" }}>
            <span style={{ display: "inline-block", fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", color: "#22c55e", textTransform: "uppercase", marginBottom: "0.75rem" }}>
              Dekhiye kaise hota hai
            </span>
            <h2 style={{ fontSize: "clamp(1.6rem, 3.5vw, 2.4rem)", fontWeight: 800, color: "#fdf8f0", letterSpacing: "-0.02em", margin: 0, lineHeight: 1.2 }}>
              Boliye, dekhiye <span style={{ color: "#22c55e" }}>kaam ho jaaye</span>
            </h2>
          </div>

          {/* ── Floating result cards ──────────────────────────── */}
          <div style={{
            position: "relative", height: "220px",
            marginBottom: "4rem", display: "flex",
            alignItems: "center", justifyContent: "center",
          }}>
            {/* Card 1: Sale logged */}
            <div style={{
              position: "absolute", left: "clamp(0px, 8%, 80px)", top: "10px",
              transform: "rotate(-4deg)",
              background: "rgba(255,255,255,0.04)", border: "1px solid rgba(34,197,94,0.25)",
              borderRadius: "14px", padding: "16px 20px", width: "200px",
              boxShadow: "0 12px 40px rgba(0,0,0,0.4)",
              zIndex: 1,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" }}>
                <span style={{ fontSize: "0.6rem", fontWeight: 700, color: "#22c55e", background: "rgba(34,197,94,0.12)", padding: "2px 7px", borderRadius: "999px" }}>✓ Sale Logged</span>
              </div>
              <p style={{ margin: 0, fontSize: "0.95rem", fontWeight: 700, color: "#fdf8f0" }}>Sugar — ₹40</p>
              <p style={{ margin: "2px 0 0", fontSize: "0.72rem", color: "rgba(253,248,240,0.45)" }}>500g · Aaj 4:23 pm</p>
              <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "4px" }}>
                <div style={{ flex: 1, height: 2, background: "rgba(34,197,94,0.2)", borderRadius: 2 }}>
                  <div style={{ width: "100%", height: "100%", background: "#22c55e", borderRadius: 2 }} />
                </div>
                <span style={{ fontSize: "0.65rem", color: "#22c55e" }}>Done</span>
              </div>
            </div>

            {/* Card 2: Udhaar updated (center, slightly raised) */}
            <div style={{
              position: "absolute", left: "50%", top: "0px",
              transform: "translateX(-50%) rotate(1.5deg)",
              background: "rgba(255,255,255,0.05)", border: "1px solid rgba(34,197,94,0.3)",
              borderRadius: "14px", padding: "16px 20px", width: "215px",
              boxShadow: "0 16px 48px rgba(0,0,0,0.5)",
              zIndex: 3,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" }}>
                <span style={{ fontSize: "0.6rem", fontWeight: 700, color: "#f59e0b", background: "rgba(245,158,11,0.12)", padding: "2px 7px", borderRadius: "999px" }}>↑ Udhaar Updated</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ width: 32, height: 32, borderRadius: "50%", background: "rgba(245,158,11,0.15)", border: "1px solid rgba(245,158,11,0.3)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.75rem", fontWeight: 700, color: "#f59e0b" }}>R</div>
                <div>
                  <p style={{ margin: 0, fontSize: "0.9rem", fontWeight: 700, color: "#fdf8f0" }}>Ramesh</p>
                  <p style={{ margin: 0, fontSize: "0.72rem", color: "#f59e0b" }}>Baaki: ₹700</p>
                </div>
              </div>
            </div>

            {/* Card 3: Daily summary */}
            <div style={{
              position: "absolute", right: "clamp(0px, 8%, 80px)", top: "20px",
              transform: "rotate(3.5deg)",
              background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: "14px", padding: "16px 20px", width: "195px",
              boxShadow: "0 12px 40px rgba(0,0,0,0.4)",
              zIndex: 2,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" }}>
                <span style={{ fontSize: "0.6rem", fontWeight: 700, color: "rgba(253,248,240,0.5)", background: "rgba(255,255,255,0.07)", padding: "2px 7px", borderRadius: "999px" }}>📊 Aaj Ka Hisaab</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                <div>
                  <p style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800, color: "#fdf8f0" }}>₹240</p>
                  <p style={{ margin: 0, fontSize: "0.68rem", color: "rgba(253,248,240,0.4)" }}>Kul Bikri</p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <p style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#f59e0b" }}>₹700</p>
                  <p style={{ margin: 0, fontSize: "0.68rem", color: "rgba(253,248,240,0.4)" }}>Udhaar</p>
                </div>
              </div>
            </div>
          </div>

          {/* ── Story beats with mini mockups ─────────────────────── */}
          <div style={{ display: "flex", flexDirection: "column", gap: "3rem" }}>

            {/* Beat 1 */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3rem", alignItems: "center" }} className="story-grid">
              <div>
                <div style={{ display: "inline-block", fontSize: "0.65rem", fontWeight: 700, color: "#22c55e", background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.2)", borderRadius: "999px", padding: "3px 10px", marginBottom: "0.75rem" }}>
                  Situation 1
                </div>
                <h3 style={{ fontSize: "clamp(1rem, 2vw, 1.3rem)", fontWeight: 700, color: "#fdf8f0", margin: "0 0 0.5rem 0", lineHeight: 1.3 }}>
                  Customer chala gaya, udhaar bol diya
                </h3>
                <p style={{ fontSize: "0.9rem", color: "rgba(253,248,240,0.5)", lineHeight: 1.7, margin: 0 }}>
                  Ramesh khata kholne ka wait nahi karta. Aap bas bolte hain — Dukaan Saathi turant khate mein note karta hai, baaki balance update hota hai.
                </p>
              </div>
              {/* Mini chat mockup */}
              <div style={{
                background: "rgba(10,8,4,0.8)", border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: "14px", padding: "14px", fontSize: "0.78rem",
              }}>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
                  <div style={{ background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.2)", borderRadius: "10px 10px 2px 10px", padding: "7px 11px", maxWidth: "80%" }}>
                    <p style={{ margin: 0, color: "#fdf8f0" }}>Ramesh ko ₹200 udhaar diya</p>
                  </div>
                </div>
                <div style={{ display: "flex", marginBottom: "12px" }}>
                  <div style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "10px 10px 10px 2px", padding: "7px 11px", maxWidth: "80%" }}>
                    <p style={{ margin: 0, color: "rgba(253,248,240,0.8)" }}>Ho gaya! Ramesh baaki: ₹<span style={{ color: "#f59e0b", fontWeight: 700 }}>700</span> 📒</p>
                  </div>
                </div>
                {/* Mini khata row */}
                <div style={{ background: "rgba(34,197,94,0.05)", border: "1px solid rgba(34,197,94,0.15)", borderRadius: "8px", padding: "8px 10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
                    <div style={{ width: 24, height: 24, borderRadius: "50%", background: "rgba(245,158,11,0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.6rem", fontWeight: 700, color: "#f59e0b" }}>R</div>
                    <span style={{ color: "rgba(253,248,240,0.7)", fontSize: "0.72rem" }}>Ramesh</span>
                  </div>
                  <span style={{ color: "#f59e0b", fontWeight: 700, fontSize: "0.8rem" }}>₹700 ↑</span>
                </div>
              </div>
            </div>

            {/* Divider */}
            <div style={{ height: 1, background: "rgba(255,255,255,0.05)" }} />

            {/* Beat 2 */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3rem", alignItems: "center" }} className="story-grid">
              {/* Mini summary mockup */}
              <div style={{
                background: "rgba(10,8,4,0.8)", border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: "14px", padding: "14px",
              }}>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
                  <div style={{ background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.2)", borderRadius: "10px 10px 2px 10px", padding: "7px 11px" }}>
                    <p style={{ margin: 0, fontSize: "0.78rem", color: "#fdf8f0" }}>Aaj ka summary batao</p>
                  </div>
                </div>
                <div style={{ display: "flex", marginBottom: "10px" }}>
                  <div style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "10px 10px 10px 2px", padding: "8px 11px" }}>
                    <p style={{ margin: 0, fontSize: "0.78rem", color: "rgba(253,248,240,0.8)" }}>Aaj 6 sale, kul <span style={{ color: "#fdf8f0", fontWeight: 700 }}>₹240</span> 🎉</p>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                  {[{ label: "Kul Vikri", val: "₹240", c: "#fdf8f0" }, { label: "Total Udhaar", val: "₹700", c: "#f59e0b" }, { label: "Transactions", val: "6", c: "#22c55e" }, { label: "Customers", val: "2", c: "rgba(253,248,240,0.5)" }].map(s => (
                    <div key={s.label} style={{ background: "rgba(255,255,255,0.03)", borderRadius: "7px", padding: "7px 9px" }}>
                      <p style={{ margin: 0, fontSize: "0.6rem", color: "rgba(253,248,240,0.4)" }}>{s.label}</p>
                      <p style={{ margin: 0, fontSize: "0.85rem", fontWeight: 700, color: s.c }}>{s.val}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ display: "inline-block", fontSize: "0.65rem", fontWeight: 700, color: "#22c55e", background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.2)", borderRadius: "999px", padding: "3px 10px", marginBottom: "0.75rem" }}>
                  Situation 2
                </div>
                <h3 style={{ fontSize: "clamp(1rem, 2vw, 1.3rem)", fontWeight: 700, color: "#fdf8f0", margin: "0 0 0.5rem 0", lineHeight: 1.3 }}>
                  Din khatam, hisaab poochiye
                </h3>
                <p style={{ fontSize: "0.9rem", color: "rgba(253,248,240,0.5)", lineHeight: 1.7, margin: 0 }}>
                  Dus second mein pura din ka hisaab — kitni bikri, kitna udhaar baaki, kaun-kaun ka. Koi spreadsheet nahi, koi calculator nahi. Bas boliye.
                </p>
              </div>
            </div>
          </div>
        </div>

        <style>{`
          @media (max-width: 720px) {
            .story-grid { grid-template-columns: 1fr !important; }
            .story-grid > div:first-child { order: 1; }
          }
        `}</style>
      </section>

      {/* ══════════════════════════════════════════════════════════
          HOW IT WORKS — with mini app mockup cards
      ══════════════════════════════════════════════════════════ */}
      <section id="how-it-works" style={{
        background: "#100b05",
        padding: "clamp(4rem, 8vw, 7rem) clamp(1.5rem, 6vw, 5rem)",
        borderTop: "1px solid rgba(255,255,255,0.06)",
      }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "3.5rem" }}>
            <span style={{ display: "inline-block", fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", color: "#22c55e", textTransform: "uppercase", marginBottom: "0.75rem" }}>
              Kaise Kaam Karta Hai
            </span>
            <h2 style={{ fontSize: "clamp(1.6rem, 3.5vw, 2.4rem)", fontWeight: 800, color: "#fdf8f0", letterSpacing: "-0.02em", margin: 0, lineHeight: 1.2 }}>
              Teen aaasaan <span style={{ color: "#22c55e" }}>kadam</span>
            </h2>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "0", position: "relative" }}>
            {/* Connecting line */}
            <div style={{ position: "absolute", top: "44px", left: "calc(16.6% + 28px)", right: "calc(16.6% + 28px)", height: "1px", background: "linear-gradient(to right, rgba(34,197,94,0.4), rgba(34,197,94,0.2), rgba(34,197,94,0.4))", pointerEvents: "none" }} className="steps-line" />

            {HOW_STEPS.map((step, i) => (
              <HowStep key={i} step={step} index={i} />
            ))}
          </div>
        </div>
        <style>{`@media (max-width: 640px) { .steps-line { display: none !important; } }`}</style>
      </section>

      {/* ══════════════════════════════════════════════════════════
          ABOUT
      ══════════════════════════════════════════════════════════ */}
      <section id="about" style={{
        background: "#0d0806",
        padding: "clamp(4rem, 8vw, 7rem) clamp(1.5rem, 6vw, 5rem)",
        borderTop: "1px solid rgba(255,255,255,0.06)",
        position: "relative", overflow: "hidden",
      }}>
        {/* Subtle ambient glow */}
        <div style={{ position: "absolute", top: "50%", left: "30%", transform: "translate(-50%,-50%)", width: "500px", height: "500px", background: "radial-gradient(ellipse, rgba(200,120,20,0.07) 0%, transparent 70%)", pointerEvents: "none" }} />

        <div style={{ maxWidth: "1100px", margin: "0 auto", position: "relative" }}>
          {/* 2-column grid */}
          <div className="about-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4rem", alignItems: "center" }}>

            {/* LEFT — text */}
            <div>
              <span style={{ display: "inline-block", fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", color: "#22c55e", textTransform: "uppercase", marginBottom: "1.5rem" }}>
                Hamare Baare Mein
              </span>
              <div style={{ fontSize: "4rem", lineHeight: 0.8, color: "rgba(34,197,94,0.25)", marginBottom: "1rem", fontFamily: "Georgia, serif", userSelect: "none" }}>"</div>
              <p style={{ fontSize: "clamp(1rem, 1.8vw, 1.15rem)", color: "rgba(253,248,240,0.78)", lineHeight: 1.85, fontWeight: 400, margin: "0 0 2rem 0", fontStyle: "italic" }}>
                Har din, India ke lakhon dukaandaar apne dimaag mein hisaab rakhte hain —
                kaun udhaar leke gaya, kitna baaki hai, aaj kitni bikri hui.
                Ek notebook, jo sirf unhi ko samajh aata hai.{" "}
                <span style={{ color: "#fdf8f0", fontStyle: "normal", fontWeight: 600 }}>Dukaan Saathi ye burden unke kaandhon se utaata hai</span>{" "}
                — app kholiye, mic dabaiye aur boliye.{" "}
                <span style={{ color: "#4ade80", fontStyle: "normal" }}>Ledger update hone par app confirmation dikhata hai.</span>
              </p>
              <div style={{ width: "40px", height: "1px", background: "rgba(34,197,94,0.35)", margin: "0 0 1.5rem" }} />
              <p style={{ fontSize: "0.78rem", color: "rgba(253,248,240,0.3)", letterSpacing: "0.02em", margin: "0 0 2rem 0" }}>
                Ledger local SQLite mein save hota hai. Chat Groq ko aur TTS text Microsoft Edge TTS ko bheja jaata hai.
              </p>
              <a href="/app" style={{
                display: "inline-flex", alignItems: "center", gap: "8px",
                padding: "12px 28px", borderRadius: "999px",
                background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.4)",
                color: "#4ade80", fontSize: "0.9rem", fontWeight: 600,
                textDecoration: "none", transition: "all 0.2s",
              }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(34,197,94,0.22)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(34,197,94,0.65)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(34,197,94,0.1)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(34,197,94,0.4)"; }}
              >
                <MicIcon size={16} /> Abhi try karo — Awaaz Se Baat Karo
              </a>
            </div>

            {/* RIGHT — image clearly visible */}
            <div style={{ position: "relative" }}>
              {/* Glow halo behind image */}
              <div style={{
                position: "absolute", inset: "-16px",
                background: "radial-gradient(ellipse at center, rgba(34,197,94,0.08) 0%, transparent 70%)",
                borderRadius: "24px", pointerEvents: "none",
              }} />
              <div style={{
                borderRadius: "20px", overflow: "hidden",
                border: "1px solid rgba(34,197,94,0.18)",
                boxShadow: "0 24px 60px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.04)",
                position: "relative",
              }}>
                {/* Tiny "LIVE" badge overlay */}
                <div style={{
                  position: "absolute", top: "14px", left: "14px", zIndex: 2,
                  display: "flex", alignItems: "center", gap: "6px",
                  background: "rgba(8,5,2,0.72)", backdropFilter: "blur(8px)",
                  border: "1px solid rgba(34,197,94,0.3)", borderRadius: "999px",
                  padding: "5px 11px",
                }}>
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 6px #22c55e", animation: "recPulse 1.5s infinite" }} />
                  <span style={{ fontSize: "0.62rem", fontWeight: 700, color: "#4ade80", letterSpacing: "0.06em" }}>VOICE-FIRST WORKFLOW</span>
                </div>
                <img
                  src="/duk.png"
                  alt="Dukaandaar Dukaan Saathi use karte hue"
                  style={{ width: "100%", display: "block", objectFit: "cover", objectPosition: "center top", aspectRatio: "4/3" }}
                />
              </div>
            </div>

          </div>
        </div>
        <style>{`.about-grid { } @media (max-width: 768px) { .about-grid { grid-template-columns: 1fr !important; } }`}</style>
      </section>

      {/* ══════════════════════════════════════════════════════════
          FAQ ACCORDION
      ══════════════════════════════════════════════════════════ */}
      <section id="faq" style={{
        background: "#0a0703",
        padding: "clamp(4rem, 8vw, 6rem) clamp(1.5rem, 6vw, 5rem)",
        borderTop: "1px solid rgba(255,255,255,0.06)",
      }}>
        <div style={{ maxWidth: "720px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "3rem" }}>
            <span style={{ display: "inline-block", fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", color: "#22c55e", textTransform: "uppercase", marginBottom: "0.75rem" }}>
              Aapke Sawaal
            </span>
            <h2 style={{ fontSize: "clamp(1.4rem, 3vw, 2rem)", fontWeight: 800, color: "#fdf8f0", letterSpacing: "-0.02em", margin: 0, lineHeight: 1.2 }}>
              Kuch poochna hai? <span style={{ color: "#22c55e" }}>Hum hain na.</span>
            </h2>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0" }}>
            {FAQS.map((faq, i) => (
              <div key={i} style={{
                borderBottom: "1px solid rgba(255,255,255,0.07)",
                overflow: "hidden",
              }}>
                <button
                  onClick={() => toggleFaq(i)}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "1.25rem 0", background: "none", border: "none", cursor: "pointer",
                    textAlign: "left", gap: "1rem",
                  }}
                >
                  <span style={{ fontSize: "0.95rem", fontWeight: 600, color: openFaq === i ? "#4ade80" : "#fdf8f0", transition: "color 0.2s", lineHeight: 1.4 }}>
                    {faq.q}
                  </span>
                  <div style={{
                    width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
                    background: openFaq === i ? "rgba(34,197,94,0.15)" : "rgba(255,255,255,0.05)",
                    border: `1px solid ${openFaq === i ? "rgba(34,197,94,0.4)" : "rgba(255,255,255,0.1)"}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    transition: "all 0.2s",
                    transform: openFaq === i ? "rotate(45deg)" : "rotate(0deg)",
                  }}>
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke={openFaq === i ? "#22c55e" : "rgba(253,248,240,0.5)"} strokeWidth="1.8" strokeLinecap="round">
                      <line x1="6" y1="2" x2="6" y2="10" />
                      <line x1="2" y1="6" x2="10" y2="6" />
                    </svg>
                  </div>
                </button>
                <div style={{
                  maxHeight: openFaq === i ? "200px" : "0",
                  overflow: "hidden",
                  transition: "max-height 0.35s ease",
                }}>
                  <p style={{ margin: "0 0 1.25rem 0", fontSize: "0.88rem", color: "rgba(253,248,240,0.55)", lineHeight: 1.75, paddingRight: "2.5rem" }}>
                    {faq.a}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────────── */}
      <footer style={{
        background: "#0d0806", borderTop: "1px solid rgba(255,255,255,0.05)",
        padding: "1.5rem 2rem", textAlign: "center",
      }}>
        <p style={{ margin: 0, fontSize: "0.75rem", color: "rgba(253,248,240,0.2)" }}>
          © 2026 Dukaan Saathi · Made with ❤️ for kirana owners across India
        </p>
      </footer>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   DATA
══════════════════════════════════════════════════════════════ */

const STRIP_FEATURES = [
  { icon: <VoiceIcon />, label: "Awaaz se Kaam", sub: "Boliye, main sun raha hoon" },
  { icon: <UdhaarIcon />, label: "Udhaar ka Hisaab", sub: "Ramesh ka ₹700 baaki — ek nazar mein" },
  { icon: <SalesIcon />, label: "Sales ki Report", sub: "Roz ka hisaab, ek awaaz mein" },
];

const FEATURE_CARDS = [
  {
    img: "/feat-voice.jpg",
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" /><line x1="2" y1="9" x2="2" y2="15" /><line x1="5" y1="6" x2="5" y2="18" /><line x1="22" y1="9" x2="22" y2="15" /><line x1="19" y1="6" x2="19" y2="18" /></svg>,
    title: "Voice Se Sales Log Karo",
    desc: "Mic dabakar boliye 'sugar becha 40 rupaye mein' — Dukaan Saathi sale ko ledger mein note karega.",
  },
  {
    img: "/feat-udhaar.jpg",
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
    title: "Udhaar Tracking",
    desc: "Ramesh ka ₹700 baaki — ek nazar mein pata chal jaaye. Bina notebook ke, bina bhoolne ke.",
  },
  {
    img: "/feat-hisaab.jpg",
    icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /><path d="M3 20h18" /></svg>,
    title: "Roz Ka Hisaab",
    desc: "'Aaj ka summary batao' — turant ₹240 ki bikri, 6 transactions, aur Ramesh ka ₹700 baaki. Dus second mein.",
  },
];

const HOW_STEPS = [
  {
    img: "/how-boliye.jpg",
    title: "Boliye",
    desc: "Mic dabao aur boliye jaise kisi insaan se bolte ho — 'Ramesh ko 200 udhaar diya'",
    mockup: (
      <div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "6px" }}>
          <div style={{ background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.2)", borderRadius: "8px 8px 2px 8px", padding: "5px 9px" }}>
            <p style={{ margin: 0, fontSize: "0.7rem", color: "#fdf8f0" }}>Ramesh ko ₹200 udhaar diya</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "4px", alignItems: "center", marginLeft: "4px" }}>
          {[0, 0.15, 0.3].map(d => <span key={d} style={{ width: 5, height: 5, borderRadius: "50%", background: "#22c55e", display: "inline-block", animation: `typingDot 1.2s ${d}s infinite` }} />)}
        </div>
      </div>
    ),
  },
  {
    img: "/how-ai.jpg",
    title: "Dukaan Saathi Samjhta Hai",
    desc: "AI turant samajhta hai — sale log karna hai, udhaar update karna hai, ya koi query hai",
    mockup: (
      <div style={{ textAlign: "left" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", animation: "recPulse 1.5s infinite" }} />
          <span style={{ fontSize: "0.62rem", color: "#22c55e", fontWeight: 700 }}>AI Processing...</span>
        </div>
        {["Udhaar detected ✓", "Customer: Ramesh ✓", "Amount: ₹200 ✓"].map(l => (
          <div key={l} style={{ fontSize: "0.65rem", color: "rgba(253,248,240,0.55)", padding: "2px 0", display: "flex", alignItems: "center", gap: "5px" }}>
            <span style={{ color: "#22c55e", fontSize: "0.6rem" }}>✓</span> {l}
          </div>
        ))}
      </div>
    ),
  },
  {
    img: "/how-khata.jpg",
    title: "Khata Khud Update Hota Hai",
    desc: "Nayi entry ke baad khata panel refresh hota hai — bina manually ledger khole.",
    mockup: (
      <div>
        <div style={{ fontSize: "0.6rem", color: "rgba(253,248,240,0.35)", marginBottom: "6px" }}>UDHAAR BAAKI</div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "rgba(34,197,94,0.06)", borderRadius: "6px", padding: "6px 8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <div style={{ width: 20, height: 20, borderRadius: "50%", background: "rgba(245,158,11,0.2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.55rem", fontWeight: 700, color: "#f59e0b" }}>R</div>
            <span style={{ fontSize: "0.7rem", color: "rgba(253,248,240,0.7)" }}>Ramesh</span>
          </div>
          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#f59e0b" }}>₹700</span>
        </div>
        <div style={{ fontSize: "0.6rem", color: "#22c55e", marginTop: "5px", textAlign: "right" }}>↑ Updated just now</div>
      </div>
    ),
  },
];

const FAQS = [
  {
    q: "Kya mera data safe hai?",
    a: "Ledger backend machine ke local SQLite database mein save hota hai. Chat text Groq ko, TTS text Microsoft Edge TTS ko, aur speech recognition browser ke provider ko process karne ke liye bheja ja sakta hai. Production use se pehle in providers ki privacy terms dekhein.",
  },
  {
    q: "Kya ye Hindi aur English dono samajhta hai?",
    a: "Hindi/Hinglish, English aur kai Indian languages select kar sakte hain. Speech recognition selected browser language par chalta hai; language automatic detect nahi hoti. Text chat mixed Hindi-English samajhne ki koshish karta hai.",
  },
  {
    q: "Internet chahiye kya?",
    a: "Haan. Groq chat, browser speech recognition aur Edge TTS ke liye internet chahiye. Ledger local SQLite mein store hota hai, par chat aur speech services ko process karne ke liye text/audio mil sakta hai.",
  },
  {
    q: "Kitna time lagta hai seekhne mein?",
    a: "Mic permission dein, language select karein, phir mic dabakar boliye. Recognition quality browser, microphone aur network par depend karti hai.",
  },
];

/* ══════════════════════════════════════════════════════════════
   COMPONENTS
══════════════════════════════════════════════════════════════ */

function FeatureCard({ card }: { card: { img: string; icon: React.ReactNode; title: string; desc: string } }) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (imgRef.current?.complete) setImgLoaded(true);
    // fallback: always show after 1.5s regardless
    const t = setTimeout(() => setImgLoaded(true), 1500);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      style={{
        borderRadius: "16px", overflow: "hidden",
        border: hovered ? "1px solid rgba(34,197,94,0.3)" : "1px solid rgba(255,255,255,0.08)",
        background: hovered ? "rgba(34,197,94,0.04)" : "rgba(255,255,255,0.03)",
        boxShadow: hovered ? "0 12px 40px rgba(0,0,0,0.45)" : "0 4px 16px rgba(0,0,0,0.25)",
        transition: "border 0.2s, background 0.2s, box-shadow 0.2s",
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Image area — 4:3 aspect ratio */}
      <div style={{ position: "relative", width: "100%", paddingTop: "75%", overflow: "hidden", background: "rgba(160,80,15,0.22)" }}>
        <img
          ref={imgRef}
          src={card.img}
          alt={card.title}
          onLoad={() => setImgLoaded(true)}
          style={{
            position: "absolute", top: 0, left: 0, width: "100%", height: "100%",
            objectFit: "cover",
            opacity: imgLoaded ? 1 : 0,
            transform: hovered ? "scale(1.04)" : "scale(1.0)",
            transition: "opacity 0.6s ease, transform 0.55s cubic-bezier(0.25,0.46,0.45,0.94)",
          }}
        />
        {/* Gradient overlay at bottom of image for smooth blend into card body */}
        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0, height: "50%",
          background: "linear-gradient(to bottom, transparent, rgba(10,7,3,0.85))",
          pointerEvents: "none",
        }} />
      </div>
      {/* Card body */}
      <div style={{ padding: "1.25rem 1.5rem 1.5rem" }}>
        <div style={{
          width: 40, height: 40, borderRadius: 10,
          background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.2)",
          display: "flex", alignItems: "center", justifyContent: "center",
          marginBottom: "0.9rem", color: "#22c55e",
        }}>
          {card.icon}
        </div>
        <h3 style={{ fontSize: "0.95rem", fontWeight: 700, color: "#fdf8f0", margin: "0 0 0.5rem 0", lineHeight: 1.3 }}>
          {card.title}
        </h3>
        <p style={{ fontSize: "0.835rem", color: "rgba(253,248,240,0.5)", lineHeight: 1.65, margin: 0 }}>
          {card.desc}
        </p>
      </div>
    </div>
  );
}

function HowStep({ step, index }: { step: { img: string; title: string; desc: string; mockup: React.ReactNode }; index: number }) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (imgRef.current?.complete) setImgLoaded(true);
    const t = setTimeout(() => setImgLoaded(true), 1500);
    return () => clearTimeout(t);
  }, []);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "0 1.25rem 2rem", position: "relative" }}>
      {/* Number badge */}
      <div style={{
        width: 56, height: 56, borderRadius: "50%",
        background: "linear-gradient(135deg, rgba(34,197,94,0.15), rgba(34,197,94,0.05))",
        border: "1.5px solid rgba(34,197,94,0.4)",
        display: "flex", alignItems: "center", justifyContent: "center",
        marginBottom: "1rem", flexShrink: 0, position: "relative", zIndex: 1,
        boxShadow: "0 0 20px rgba(34,197,94,0.1)",
      }}>
        <span style={{ fontSize: "0.7rem", fontWeight: 800, color: "#22c55e", letterSpacing: "0.06em" }}>
          {String(index + 1).padStart(2, "0")}
        </span>
      </div>

      {/* 1:1 Photo */}
      <div style={{
        position: "relative", width: "100%", maxWidth: "220px",
        paddingTop: "0", marginBottom: "0.75rem",
      }}>
        <div style={{
          position: "relative", width: "100%", paddingTop: "100%",
          borderRadius: "14px", overflow: "hidden",
          background: "rgba(160,80,15,0.2)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
          border: "1px solid rgba(255,255,255,0.07)",
        }}>
          <img
            ref={imgRef}
            src={step.img}
            alt={step.title}
            onLoad={() => setImgLoaded(true)}
            style={{
              position: "absolute", inset: 0, width: "100%", height: "100%",
              objectFit: "cover",
              opacity: imgLoaded ? 1 : 0,
              transition: "opacity 0.6s ease",
            }}
          />
          {/* Subtle dark vignette overlay */}
          <div style={{
            position: "absolute", inset: 0,
            background: "radial-gradient(ellipse at center, transparent 50%, rgba(8,5,2,0.45) 100%)",
            pointerEvents: "none",
          }} />
        </div>
      </div>

      {/* Mini mockup card */}
      <div style={{
        background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: "12px", padding: "12px", marginBottom: "1rem",
        width: "100%", maxWidth: "220px", textAlign: "left",
      }}>
        {step.mockup}
      </div>

      <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#fdf8f0", margin: "0 0 0.5rem 0" }}>{step.title}</h3>
      <p style={{ fontSize: "0.82rem", color: "rgba(253,248,240,0.48)", lineHeight: 1.65, margin: 0, maxWidth: "220px" }}>{step.desc}</p>
    </div>
  );
}

function FeatureStrip({ icon, label, sub, delay, loaded }: { icon: React.ReactNode; label: string; sub: string; delay: number; loaded: boolean }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: "12px",
      padding: "0.75rem 1rem", borderRadius: "10px",
      background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)",
      opacity: loaded ? 1 : 0, transform: loaded ? "translateY(0)" : "translateY(10px)",
      transition: `opacity 0.5s ease ${0.8 + delay}s, transform 0.5s ease ${0.8 + delay}s`,
    }}>
      <div style={{ color: "#22c55e", flexShrink: 0 }}>{icon}</div>
      <div>
        <p style={{ margin: 0, fontWeight: 700, fontSize: "0.875rem", color: "#fdf8f0" }}>{label}</p>
        <p style={{ margin: 0, fontSize: "0.75rem", color: "rgba(253,248,240,0.45)" }}>{sub}</p>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   SVG ICONS
══════════════════════════════════════════════════════════════ */

function DukaanLogoMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10 Q12 5 21 10" /><line x1="3" y1="10" x2="3" y2="12" /><line x1="21" y1="10" x2="21" y2="12" /><line x1="3" y1="12" x2="21" y2="12" />
      <rect x="9.5" y="13" width="5" height="7" rx="2.5" /><path d="M7.5 17.5 Q7.5 22 12 22 Q16.5 22 16.5 17.5" />
    </svg>
  );
}
function MicIcon({ color = "#22c55e", size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  );
}
function VoiceIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /></svg>;
}
function UdhaarIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
}
function SalesIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>;
}
