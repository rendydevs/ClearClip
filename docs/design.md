---
name: Congrue
url: https://www.congrue.ai/
colors:
  primary: '#d8ff8f'
  background: '#ffffff'
  background-dark: '#282828'
  text-primary: '#282828'
  text-secondary: '#403e34'
  text-muted: '#636366'
  text-inverse: '#fffffa'
  surface: '#f1eee7'
  surface-dark: '#13110d'
  surface-card: '#222221'
  border: '#575859'
  accent: '#f46d2f'
  sage: '#b9d5c3'
typography:
  display:
    family: 'Perfektta'
    size: 90px
    weight: 400
    line-height: 1.2
  body:
    family: 'Instrument Sans'
    size: 16px
    weight: 400
    line-height: 1.5
  mono:
    family: 'DM Mono'
    size: 14px
    weight: 400
    line-height: 1.5
spacing:
  base: 4px
  scale: [0, 4, 8, 12, 16, 20, 24, 32]
radius:
  sm: 5px
  md: 6px
  lg: 50px
  full: 999px
elevation:
  card: '0 0 #0000'
  hover: '0 4px 12px rgba(0,0,0,0.15)'
  modal: '0 10px 30px rgba(0,0,0,0.3)'
components:
  button-primary:
    bg: '{colors.primary}'
    text: '{colors.text-primary}'
    radius: '{radius.sm}'
    padding: '1px 12px 0px 12px'
  button-secondary:
    bg: '{colors.surface-dark}'
    text: '{colors.text-inverse}'
    radius: '{radius.sm}'
    padding: '1px 12px 0px 12px'
  input:
    bg: '{colors.background}'
    border: '{colors.border}'
    radius: '{radius.sm}'
    text: '{colors.text-primary}'
  card:
    bg: '{colors.surface}'
    radius: '{radius.md}'
    border: '{colors.border}'
motion:
  duration-fast: '150ms'
  duration-base: '300ms'
  easing-standard: 'cubic-bezier(0.4, 0, 0.2, 1)'
  easing-drop: 'cubic-bezier(.16, .9, .2, 1)'
---

# Design System Inspired by Congrue

## 1. Visual Theme & Atmosphere

Congrue establishes its industrial software positioning through high-contrast pairing of deep charcoal `#282828` sections with vivid lime `#d8ff8f` interactive zones and warm paper `#f1eee7` backgrounds. Display typography is set in Perfektta at scale up to 90px against functional technical interfaces rendered in Instrument Sans 16px and DM Mono data tables.

The brand signature combines dense MEP engineering data displays with isometric 3D illustrations (`.cg-hb-illo`) and high-contrast pill-shaped action elements (`radius: 999px`). Surfaces alternate between deep near-black `#13110d` control blocks and pale structural containers separated by crisp 1px rules in `#575859`.

- **Key Characteristics**:
  - High contrast deep charcoal `#282828` paired with vibrant lime `#d8ff8f`.
  - Display typography rendered in Perfektta (90px maximum scale).
  - Technical tabular data set in DM Mono ui-monospace.
  - Interactive pills featuring 999px border-radius caps.
  - Structured MEP data grids with 1px solid borders (`#575859`).
  - Isometric engineering illustrations integrated into hero sections.
  - CSS transition durations locked to 300ms standard timing.

## 2. Color Palette & Roles

### Primary
- **Accent Lime** (`#d8ff8f`) — Primary accent color driving high-conversion buttons, status chips, and active focus highlights.
- **Accent Orange** (`#f46d2f`) — Secondary accent reserved for high-impact callout graphics and warning states.

### Neutral Scale
- **Background Light** (`#ffffff`) — Base page canvas for clean, readable content sections.
- **Background Dark** (`#282828`) — Primary dark section background creating industrial software weight.
- **Warm Gray** (`#f1eee7`) — Structural surface neutral used for cards and editorial containers.
- **Surface Dark** (`#13110d`) — Deep control panel fill for embedded diagnostic interfaces.
- **Sage Green** (`#b9d5c3`) — Muted supporting tone for technical drawing backgrounds.

### Text & Ink
- **Text Primary** (`#282828`) — Main body ink on light backgrounds, ensuring a 14.74:1 AAA contrast ratio.
- **Text Secondary** (`#403e34`) — Dark olive body and heading text on secondary surfaces.
- **Text Muted** (`#636366`) — De-emphasized metadata and table labels.
- **Text Inverse** (`#fffffa`) — High-contrast bright ink for dark charcoal sections.

### Surface & Borders
- **Rule Strong** (`#575859`) — High-visibility structural borders dividing table rows and layout modules.
- **Surface 700** (`#222221`) — Dark card container surface within heavy sections.

## 3. Typography Rules

- **Font Family**: Perfektta (headings), Instrument Sans (body), DM Mono (code/data). Fallback stack: `ui-sans-serif, system-ui, sans-serif`.
- **Hierarchy**:
  - **Display**: `Perfektta` `90px` `400` · line-height `1.2` · tracking `-0.01em` · Hero impact headings.
  - **H1**: `Perfektta` `45px` `400` · line-height `1.2` · tracking `-0.01em` · Primary section titles.
  - **H2**: `Perfektta` `24px` `400` · line-height `1.2` · tracking `-0.01em` · Sub-section section anchors.
  - **H3**: `Perfektta` `21px` `400` · line-height `1.2` · tracking `-0.01em` · Card titles and feature headers.
  - **Body**: `Instrument Sans` `16px` `400` · line-height `1.5` · tracking `normal` · Core paragraph text.
  - **Caption**: `Instrument Sans` `11px` `400` · line-height `1.5` · tracking `normal` · Table metadata and badge labels.
  - **Code/Mono**: `DM Mono` `14px` `400` · line-height `1.5` · tracking `normal` · Financial figures and schedule part numbers.

- **Principles**:
  - Pair Perfektta display headings with Instrument Sans body copy to balance editorial warmth with technical precision.
  - Render all financial totals, schedule codes, and line item IDs in DM Mono for strict columnar alignment.
  - Restrict font weights strictly to 400 (regular) and 600/700 (bold) to maintain stark architectural hierarchy.
  - Maintain tight tracking (`-.01em`) on all heading roles to project engineering density.

## 4. Component Stylings

### Buttons

Primary button features a lime background (`#d8ff8f`) with dark text (`#282828`), 5px border-radius, and 300ms transitions. Secondary buttons use dark surfaces (`#313130`) with inverse text (`#fffffa`).

```css
.btn-primary {
  background-color: #d8ff8f;
  color: #282828;
  font-family: "Instrument Sans", sans-serif;
  font-size: 11px;
  font-weight: 500;
  padding: 1px 12px 0px 12px;
  border: 1px solid #d8ff8f;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms ease;
}

.btn-primary:hover {
  background-color: #b9d5c3; /* inferred from screenshot */
  border-color: #b9d5c3; /* inferred from screenshot */
}

.btn-primary:active {
  transform: translateY(1px);
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background-color: #313130;
  color: #fffffa;
  font-family: "Instrument Sans", sans-serif;
  font-size: 11px;
  font-weight: 500;
  padding: 1px 12px 0px 12px;
  border: 1px solid #fffffa;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  transition: background-color 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

.btn-secondary:hover {
  background-color: #222221; /* inferred from screenshot */
}

.btn-secondary:active {
  transform: translateY(1px);
}

.btn-secondary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

### Cards & Containers

Standard structural cards utilize warm gray backgrounds (`#f1eee7`) or surface dark fills (`#222221`) with sharp 4px or 6px radii and 1px borders.

```css
.card {
  background-color: #f1eee7;
  color: #282828;
  border: 1px solid #575859;
  border-radius: 6px;
  padding: 24px;
  transition: border-color 300ms cubic-bezier(0.4, 0, 0.2, 1), box-shadow 300ms ease;
}

.card:hover {
  border-color: #282828;
  box-shadow: 0 4px 12px rgba(0,0,0,0.15); /* inferred from screenshot */
}
```

### Inputs & Forms

Text inputs use clean white backgrounds with dark borders, transitioning to a distinct lime focus ring.

```css
.form-input {
  background-color: #ffffff;
  color: #282828;
  border: 1px solid #575859;
  border-radius: 5px;
  font-family: "Instrument Sans", sans-serif;
  font-size: 14px;
  padding: 8px 12px;
  transition: border-color 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

.form-input:focus {
  outline: none;
  border-color: #d8ff8f;
  box-shadow: 0 0 0 2px rgba(216, 255, 143, 0.3); /* inferred from screenshot */
}

.form-input:disabled {
  background-color: #f1eee7;
  cursor: not-allowed;
  opacity: 0.7;
}

.form-label {
  font-family: "Instrument Sans", sans-serif;
  font-size: 11px;
  font-weight: 500;
  color: #403e34;
  margin-bottom: 4px;
  display: block;
}
```

### Navigation

Top navigation bars sit flush against dark backgrounds with mono-styled utility links and pill CTAs.

```css
.nav-bar {
  background-color: #282828;
  color: #fffffa;
  border-bottom: 1px solid rgba(255, 255, 250, 0.1);
  padding: 16px 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.nav-link {
  font-family: "DM Mono", monospace;
  font-size: 14px;
  color: #f1eee7;
  text-decoration: none;
  transition: color 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

.nav-link:hover {
  color: #d8ff8f;
}

.nav-link.active {
  color: #d8ff8f;
  border-bottom: 1px solid #d8ff8f;
}
```

### Links

Standard textual links feature clean hover color shifts between dark charcoal and accent lime.

```css
.link-standard {
  color: #282828;
  font-family: "Instrument Sans", sans-serif;
  text-decoration: underline;
  text-underline-offset: 3px;
  transition: color 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

.link-standard:hover {
  color: #f46d2f;
}

.link-standard:visited {
  color: #403e34;
}
```

### Badges

Status badges use pill geometries (`radius: 999px`) with muted text and subtle borders.

```css
.badge {
  background-color: transparent;
  color: #9e9e9e;
  border: 1px solid #9e9e9e;
  border-radius: 999px;
  font-family: "Instrument Sans", sans-serif;
  font-size: 11px;
  padding: 0px 10px;
  display: inline-flex;
  align-items: center;
  height: 22px;
  transition: all 300ms ease;
}
```

## 5. Layout Principles

- **Spacing System**: Base unit 4px → scale: `0, 4, 8, 12, 16, 20, 24, 32`.
  - Usage Context:
    - `4px` (`spacing.1`): Tight internal padding for badge tags and button borders.
    - `8px` (`spacing.2`): Gap between inline icon elements and input padding.
    - `12px` (`spacing.3`): Standard horizontal button padding (`1px 12px`).
    - `16px` (`spacing.4`): Section internal horizontal padding (`px-6`).
    - `24px` (`spacing.6`): Card container padding and grid item gaps.
    - `32px` (`spacing.8`): Navigation bar padding and minor section gaps.
- **Grid & Container** *(Suggested — not measured)*: Max width 1100px (`--breakpoint-wide`), 12-column flexible structural grid, 24px gutters, responsive section top padding (`clamp(56px, 7vw, 104px)`). _Note: container widths and column counts are not extracted from the source. The values below are reasonable defaults inferred from the visible layout density._
- **Whitespace Philosophy**: Generous section gaps (`clamp(80px, 8.5vw, 140px)`) isolate heavy technical schedule data from marketing narrative blocks, maintaining professional breathing room.
- **Border Radius Scale**:
  - `5px` (`--radius-sm`): Buttons, form inputs, and primary container rounding.
  - `6px` (`--card-radius`): Structural feature cards.
  - `50px` (`--frame-radius`): Large media wrappers and inset interactive canvases.
  - `999px` (`--radius-full`): Pill badges and interactive status filters.

## 6. Depth & Elevation

- **Flat (z-0)**: `0 0 #0000` — Base structural grid backgrounds and static text blocks.
- **Surface Layer (z-1)**: `0 1px 2px rgba(0,0,0,0.05)` — Interactive schedule tables and active focus buttons (`button.cg-focus-inset`).
- **Elevated Card (z-3)**: `0 4px 12px rgba(0,0,0,0.15)` — Floating feature callouts and secondary component containers.
- **Modal Overlay (z-9)**: `0 10px 30px rgba(0,0,0,0.3)` — Interactive popups (`.tf-v1-popup`) and dropdown menus.
- **Stage Showcase (exception, `--shadow-stage`)**: `0 1px 0 rgba(255,255,255,0.08)`, `0 60px 120px -40px rgba(0,0,0,0.7)`, `0 25px 45px -25px rgba(0,0,0,0.5)` — hanya untuk bingkai `ContainerScroll` di atas permukaan gelap.

Shadows are restrained to maintain a flat, high-precision architectural drafting aesthetic. Elevation is communicated primarily through crisp 1px borders (`#575859`) and stark background color shifts (`#282828` to `#fffffa`) rather than heavy multi-layered drop shadows. Pengecualiannya adalah token `--shadow-stage` di `app/globals.css` untuk kedalaman bingkai showcase `ContainerScroll`.

## 7. Do's and Don'ts

### Do's
- Use `#282828` for primary text on `#ffffff` backgrounds, achieving a AAA contrast ratio of 14.74:1.
- Apply `DM Mono` for all schedule part numbers, monetary values, and line item IDs.
- Restrict button padding to `1px 12px 0px 12px` to match the exact .button-primary spec.
- Set display headers in `Perfektta` at sizes up to `90px` with `-0.01em` tracking.
- Apply `radius: 999px` on all filter pills and category tags like the Primary Button variants.
- Use `#d8ff8f` exclusively for high-priority interactive highlights and primary CTA buttons.
- Maintain at least `24px` of padding inside all standard structural Cards and Containers.
- Ensure all form inputs include a `#d8ff8f` focus ring and a 5px border-radius.

### Don'ts
- Never place `#636366` muted text on `#313130` dark backgrounds, as it fails WCAG contrast at 2.17:1.
- Do not mix Instrument Sans into display headings; reserve Perfektta for headings over 21px.
- Never use unstyled rounded corners outside the 5px, 6px, and 999px defined radius tokens.
- Do not apply heavy drop shadows (`0 20px 25px`) on standard Cards; use 1px solid borders (`#575859`) instead.
- Never override DM Mono table cells with proportional sans-serif fonts in data schedules.
- Do not use primary orange (`#f46d2f`) for standard button backgrounds; reserve it for callout accents.
- Never reduce button font-weight below 500 when using the 11px caption scale.
- Do not set container padding below the 16px (`px-6`) baseline established in navigation elements.

## 8. Responsive Behavior *(Suggested — not measured)*

_Note: breakpoints below are industry-standard recommendations, not measurements from the source. Adjust to the brand's actual media queries when implementing._

- **Mobile Small** (~480px):
  - Perfektta display headings scale down to 32px; schedule tables collapse to stacked card rows.
- **Mobile Large** (~720px):
  - Navigation links collapse into a vertical drawer; interactive illustration canvases scale down using transform.
- **Tablet** (~880px):
  - Two-column feature grids collapse to single-column blocks; spacing gaps adjust to 20px.
- **Desktop** (~900px):
  - Standard multi-column schedule grids expand to full width; 12-column layouts engage.
- **Desktop Large** (~1100px):
  - Max-width container bounds engage at 1100px with centered editorial margins and 64px section padding.

- **Touch Targets**:
  - Minimum touch target height of 44px on mobile viewports for all interactive buttons and table rows.
  - Maintain at least 8px spacing between adjacent pill badges to prevent accidental activation.

- **Collapsing Strategy**:
  - Navigation: collapse 5 top links into hamburger menu while the primary accent CTA remains visible.
  - Cards: stack multi-column feature grids vertically on viewports under 880px.
  - Typography: scale Display 90px down smoothly via CSS clamp (`clamp(32px, 6.25vw, 90px)`).
  - Padding: compress section vertical padding from 104px down to 56px on mobile viewports.
  - Forms: stack form labels directly above text inputs with 4px vertical gaps.
  - Spacing: clamp layout grid gaps from 32px down to 16px on compact screens.

## 9. Agent Prompt Guide

- **Quick Color Reference**:
  - `colors.primary`: `#d8ff8f`
  - `colors.background`: `#ffffff`
  - `colors.background-dark`: `#282828`
  - `colors.text-primary`: `#282828`
  - `colors.text-secondary`: `#403e34`
  - `colors.text-muted`: `#636366`
  - `colors.text-inverse`: `#fffffa`
  - `colors.surface`: `#f1eee7`
  - `colors.surface-dark`: `#13110d`
  - `colors.border`: `#575859`
  - `colors.accent`: `#f46d2f`
  - `colors.sage`: `#b9d5c3`

- **Iteration Guide**:
  1. Always use Perfektta for headings (`21px` to `90px`) and Instrument Sans for body text (`16px`).
  2. Always render financial totals, part numbers, and schedule data in DM Mono (`14px`).
  3. Always apply 5px border-radius (`--radius-sm`) to buttons and form inputs.
  4. Always use 999px border-radius (`--radius-full`) for status category filter pills.
  5. Always maintain a 300ms transition duration (`--dur-state`) with cubic-bezier timing on interactive state changes.
  6. Always use `#282828` text on `#ffffff` backgrounds to guarantee AAA contrast compliance.
  7. Always apply 1px solid borders in `#575859` to define cards and structural schedule grid rows.
  8. Always use `#d8ff8f` as the primary interactive fill for high-priority CTA buttons.
  9. Always enforce flat, border-driven elevation rather than heavy multi-layered drop shadows.
  10. Always clamp display heading sizes to ensure smooth scaling between mobile and desktop viewports.
