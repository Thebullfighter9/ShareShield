const PRESET_LABELS = Object.freeze({
  screenshot: "Screenshot",
  full: "Full Privacy",
  streaming: "Streaming",
  custom: "Custom",
});

/**
 * Plugin-owned privacy toggle. Keeping this component independent from Discord's
 * private component tree makes it safe to remove without patching a render path.
 */
export function ShieldControl({ React, active, preset, panic, onToggle }) {
  const label = panic
    ? "Privacy screen active"
    : active
      ? `${PRESET_LABELS[preset] ?? "Custom"} protection active`
      : "Privacy protection off";

  return React.createElement(
    "button",
    {
      type: "button",
      className: `ss-shield-button${active || panic ? " ss-shield-button--active" : ""}`,
      "aria-pressed": active || panic,
      "aria-label": `${label}. Toggle ShareShield.`,
      title: `${label}. Click to toggle.`,
      onClick: onToggle,
    },
    React.createElement("span", { className: "ss-shield-button__icon", "aria-hidden": true }, "🛡"),
    React.createElement(
      "span",
      { className: "ss-shield-button__label" },
      preset === "streaming" && active
        ? "Streaming protected"
        : active
          ? "Protected"
          : "ShareShield",
    ),
  );
}

export function PanicScreen({ React, onExit }) {
  return React.createElement(
    "main",
    {
      className: "ss-panic-screen__content",
      role: "dialog",
      "aria-modal": true,
      "aria-label": "ShareShield privacy screen",
    },
    React.createElement("div", { className: "ss-panic-screen__mark", "aria-hidden": true }, "🛡"),
    React.createElement("h1", null, "Privacy screen"),
    React.createElement("p", null, "ShareShield is covering Discord and blocking interaction."),
    React.createElement(
      "button",
      { type: "button", className: "ss-panic-screen__exit", onClick: onExit },
      "Return to Discord",
    ),
  );
}

export function StreamingIndicator({ React }) {
  return React.createElement(
    "div",
    { className: "ss-streaming-indicator", role: "status", "aria-live": "polite" },
    React.createElement("span", { "aria-hidden": true }, "●"),
    " Streaming privacy active",
  );
}

export { PRESET_LABELS };
