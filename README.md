# AL SAFA — simple portfolio

A bilingual Arabic/English portfolio for Safa Abu Safa. The public site uses plain HTML, CSS and JavaScript with no build step or framework. The existing Supabase CMS and account roles are retained.

## Main experience

- Original uploaded black-and-gold logo, used as an unchanged image.
- Short introduction, a single portfolio, about section, four-field project request and contact details at the end.
- Portfolio filters: All / Design / Video / Website. Existing detailed categories map into these groups without rewriting stored projects.
- Images open in a dialog; videos load only when opened and never autoplay; websites can include a separate HTTPS visit link.
- Light/dark preference and Arabic/English preference persist in the browser.
- Visible administration links lead to `/admin/`. Access is enforced by Supabase Auth and database role policies, not by hiding that path.
- The existing ElevenLabs text assistant opens from a small footer button. It connects only after a visitor sends a message.

## Editing content

Open `/admin/` and sign in with an existing authorized account. Add portfolio projects under **معرض الأعمال**, choose the type, upload media or use the media library, optionally add a website URL, then save as a draft or publish. Only published entries appear publicly. Use **طلبات العملاء** for submitted briefs and **محتوى الصفحات** / **وسائل التواصل** for the visible copy and contact settings.

The database contained no portfolio entries when this revision was prepared. The public empty state is deliberate; the source contains no invented client projects.

## Source layout

- `index.html`: the public homepage.
- `site.css`: shared public layout and both color themes; `cms-public.css`: gallery and media-dialog components.
- `site.js`, `theme.js`: navigation, language and appearance.
- `cms-public.js`: published projects and services; `public-config.js`: editable public settings.
- `request.js`: project brief validation and submission.
- `agent-chat.js`, `assistant-ui.js`: the retained text assistant.
- `admin/`: the existing authenticated CMS with the new project types and website URL control.
- `work/`, `videos/`, `project/`, `blog/`, `services.html`: existing public routes with shared navigation and working script references.
- `assets/`: the unmodified user-provided logo and locally hosted Noto Sans Arabic fonts, with the font license.
- `qa/smoke.mjs`: browser regression tests with isolated test data.

Supabase project: `kihfrehwkbnlbizuftnz`. The browser contains only the existing publishable key. Do not add secret or service-role keys. Row Level Security remains enabled on portfolio projects, requests and user roles.

The additive hosted migration `add_portfolio_project_url` adds the nullable `portfolio_projects.project_url` field, validates HTTPS format and a 2,048-character maximum, and reloads the API schema. It does not alter existing project rows or policies.

Request limits follow the existing server policies: name up to 100 characters, description up to 2,000, and one selected service. The client accepts local or international telephone numbers of 7–15 digits and normalizes Arabic digits. Email is not required by this short form. A failed submission keeps entered data and does not claim success.

## Local development and verification

Run `python3 -m http.server 4173` from the repository root and open `http://localhost:4173/`. There is no install or build requirement for the site itself.

The CI browser suite installs a pinned Playwright version, intercepts Supabase calls, and checks the portfolio, themes, language, form validation, CMS role gates, and narrow-screen layouts. It does not submit real leads or change live portfolio records. A successful mocked sign-in test is not a claim that a real owner's credentials were used.

GitHub Pages serves the custom domain configured in `CNAME`: `alsafa.online`. Vercel project `alsafa-cms-preview` provides review deployments. Review the exact built commit before publishing it to the production branch.

Before production promotion, preserve the existing project requirement: review the preview and QA, perform the read-only security checks, and verify the deployed administration interface through a real owner session. The current review has completed mocked browser regressions and read-only live database checks; the real owner-session check remains outstanding. Keep the changes on the review branch until that check is complete.

## Design research

The design adapts ideas to this portfolio rather than importing another site's code or assets:

- [Droos Online](https://droosonline.com/): clear Arabic introduction, short navigation and contact links at the end.
- [Dennis Snellenberg](https://dennissnellenberg.com/), [Awwwards recognition](https://www.awwwards.com/sites/dennis-snellenberg): direct project presentation and a short, numbered contact form.
- [Unseen Studio](https://unseen.co/): one filterable gallery for different creative disciplines.

No reference screenshots of a website interface were available; the received image is the original AL SAFA logo.
