const PRESET_LABELS = Object.freeze({
  screenshot: "Screenshot",
  full: "Full Privacy",
  streaming: "Streaming",
  custom: "Custom",
});

function ShieldIcon({ React }) {
  return React.createElement(
    "svg",
    {
      className: "ss-shield-button__icon",
      viewBox: "0 0 24 24",
      width: "18",
      height: "18",
      "aria-hidden": true,
    },
    React.createElement("path", {
      fill: "currentColor",
      d: "M12 2 20 5.5v5.8c0 5.1-3.4 8.9-8 10.7-4.6-1.8-8-5.6-8-10.7V5.5L12 2Zm0 3.1L7 7.3v4c0 3.4 2 6.1 5 7.6 3-1.5 5-4.2 5-7.6v-4l-5-2.2Z",
    }),
  );
}

function runMenuAction(event, action) {
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.closest("details")?.removeAttribute("open");
  action?.();
}

export function ShieldControl({
  React,
  active,
  hasProtection,
  preset,
  panic,
  reveal,
  onPanic,
  onSelectPreset,
  onToggle,
}) {
  const label = panic
    ? "Privacy screen active"
    : reveal && active
      ? "Content temporarily revealed"
      : active && !hasProtection
        ? "ShareShield is on with no masks enabled"
        : active
          ? `${PRESET_LABELS[preset] ?? "Custom"} mode is on`
          : "ShareShield is off";
  const shortLabel = panic
    ? "Panic"
    : reveal && active
      ? "Revealed"
      : active && !hasProtection
        ? "No masks"
        : active
          ? preset === "streaming"
            ? "Streaming on"
            : "Shield on"
          : "ShareShield";

  return React.createElement(
    "div",
    { className: "ss-shield-control", onClick: (event) => event.stopPropagation() },
    React.createElement(
      "button",
      {
        type: "button",
        className: [
          "ss-shield-button",
          active || panic ? "ss-shield-button--active" : "",
          reveal && active ? "ss-shield-button--revealed" : "",
        ]
          .filter(Boolean)
          .join(" "),
        "aria-pressed": active || panic,
        "aria-label": `${label}. Toggle ShareShield.`,
        title: `${label}. Click to toggle.`,
        onClick: (event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggle?.();
        },
      },
      React.createElement(ShieldIcon, { React }),
      React.createElement("span", { className: "ss-shield-button__label" }, shortLabel),
    ),
    React.createElement(
      "details",
      { className: "ss-shield-menu" },
      React.createElement(
        "summary",
        {
          className: "ss-shield-menu__trigger",
          "aria-label": "ShareShield quick modes",
          title: "ShareShield quick modes",
          onClick: (event) => event.stopPropagation(),
        },
        React.createElement("span", { "aria-hidden": true }, "▾"),
      ),
      React.createElement(
        "div",
        { className: "ss-shield-menu__panel" },
        React.createElement("strong", null, label),
        React.createElement("span", null, "Choose a mode and turn it on in one step."),
        Object.entries(PRESET_LABELS)
          .filter(([value]) => value !== "custom")
          .map(([value, name]) =>
            React.createElement(
              "button",
              {
                type: "button",
                className: preset === value && active ? "ss-quick-mode--selected" : "",
                "aria-pressed": preset === value && active,
                key: value,
                onClick: (event) => runMenuAction(event, () => onSelectPreset?.(value)),
              },
              name,
            ),
          ),
        React.createElement(
          "button",
          {
            type: "button",
            className: "ss-quick-mode--panic",
            onClick: (event) => runMenuAction(event, onPanic),
          },
          "Panic screen",
        ),
      ),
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

export function StreamingIndicator({ React, reveal = false }) {
  return React.createElement(
    "div",
    {
      className: `ss-streaming-indicator${reveal ? " ss-streaming-indicator--revealed" : ""}`,
      role: "status",
      "aria-live": "polite",
    },
    React.createElement("span", { "aria-hidden": true }, "●"),
    reveal ? " Streaming mode paused — content visible" : " Streaming mode on",
  );
}

export { PRESET_LABELS };
