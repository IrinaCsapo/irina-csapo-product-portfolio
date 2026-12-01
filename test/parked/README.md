# Parked

Pieces taken off the live pages on 1 December 2026 when the two new heroes went
in. None of it is deleted. Each file here is a standalone page that actually
renders the markup, with the stylesheets it needs listed in its head, so you can
see what you have before deciding where it goes back.

| File | What it is | Where it came from |
| --- | --- | --- |
| `testimonials.html` | The "What People Say" section — five client quotes in a slider | The landing page, below the client logos |
| `capabilities-strip.html` | "I design, build and ship." and the row of capability cards | Inside the old landing hero |
| `hero-quote-slider.html` | The rotating client quote | Inside both old heroes |

Two things to know before putting any of it back:

- **The sliders need Webflow's own JavaScript.** The markup carries `w-slider`
  classes, which Webflow's bundle initialises on load. On these parked pages
  nothing drives them, so every slide simply sits stacked. Drop them into a page
  that loads the Webflow bundle and they animate again, or rebuild them as
  something simpler.
- **`capabilities.css` is now loaded by nothing but the parked page.** It stays
  in `assets/css/` for exactly that reason. `veva/index.html` uses a `.cap`
  class of its own and never loaded that sheet, so it is unaffected.

The testimonials section still exists on `ai-applications/` and
`webflow-projects/` — only the landing page's copy was taken out.
