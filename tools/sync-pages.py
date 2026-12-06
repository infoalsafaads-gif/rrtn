"""Build the existing secondary routes from the shared public header/footer."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
home = (ROOT / 'index.html').read_text()
header = re.search(r'<header class="site-header">[\s\S]*?</header>', home).group(0)
footer = home[home.index('<footer class="site-footer">'):home.index('</body>')]
for old, new in [('href="#services"', 'href="/services.html"'), ('href="#portfolio"', 'href="/work/"'), ('href="#about"', 'href="/#about"'), ('href="#contact"', 'href="/#contact"'), ('href="services.html"', 'href="/services.html"'), ('href="work/"', 'href="/work/"'), ('href="blog/"', 'href="/blog/"'), ('src="assets/', 'src="/assets/')]:
    header = header.replace(old, new)
    footer = footer.replace(old, new)

shop = home[home.index('    <section class="section shop-section"'):home.index('    <section class="studio-section"')]
shop = re.sub(r'      <div class="section-heading">[\s\S]*?</div>\n      <div class="shop-toolbar">', '      <div class="shop-toolbar">', shop, count=1)
shop = shop.replace('aria-labelledby="servicesTitle"', 'aria-label="متجر الخدمات" data-aria-en="Service store"')

pages = [
    ('services.html', 'services', 'catalog-page', 'خدمات صفا أبو صفا | AL SAFA', 'خدمات صفا أبو صفا في التصميم الجرافيكي وتطوير المواقع والفيديو والتسويق. اختر احتياجات مشروعك وأرسل طلب عرض سعر.', 'THE SERVICE SHOP', 'جاهز لفكرتك القادمة؟', 'Ready for your next big idea?', 'اختار اللي يحتاجه مشروعك. من تصميم الهوية لبرمجة الموقع، كل خدمة بتبدأ بفهم فكرتك.', 'Choose what your project needs. From visual identity to web development, every service begins with your idea.', shop),
    ('work/index.html', 'work', '', 'أعمال الصفا', 'أعمال صفا أبو صفا المنشورة في التصميم والتطوير والمحتوى.', 'SELECTED WORK', 'كل فكرة، إلها حكاية.', 'Every idea has a story.', 'مساحة لأعمالي في التصميم، الهوية، البرمجة والمحتوى.', 'A place for my work in design, identity, development and content.', '<section class="section"><div id="portfolioFilters" class="service-filters portfolio-filters"></div><div id="portfolioList" class="cms-grid" aria-live="polite"></div></section>'),
    ('videos/index.html', 'videos', '', 'الفيديو والإنتاج المرئي | الصفا', 'أعمال الفيديو والمونتاج المنشورة من الصفا.', 'MOTION & STORIES', 'أفكار تتحرّك.', 'Ideas in motion.', 'أعمالي في الفيديو والمونتاج وصناعة المحتوى المرئي.', 'Video, editing and visual storytelling from AL SAFA.', '<section class="section"><div id="videoList" class="cms-grid" aria-live="polite"></div></section>'),
    ('blog/index.html', 'blog', '', 'دفتر أفكار الصفا', 'أفكار ومقالات من الصفا عن التصميم والمواقع والمحتوى.', 'THE STUDIO JOURNAL', 'دفتر الأفكار.', 'The idea journal.', 'أفكار وتجارب من عالم التصميم والتقنية وصناعة المحتوى.', 'Thoughts on design, technology and creating good content.', '<section class="section"><div id="blogList" class="journal-list" aria-live="polite"></div></section>'),
    ('project/index.html', 'project', '', 'تفاصيل المشروع | الصفا', 'تفاصيل مشروع من معرض أعمال الصفا.', '', '', '', '', '', '<div class="article-wrap"><a class="text-link" href="/work/" data-en="Back to my work">العودة إلى الأعمال</a><article id="projectDetail" aria-live="polite"></article></div>'),
]

pages.extend([
    ('account/index.html', 'account', 'account-page', 'حسابي وطلباتي | الصفا', 'أنشئ حسابك وتابع طلباتك وخدماتك مع الصفا.', '', '', '', '', '', (ROOT / 'account/content.html').read_text()),
    ('privacy/index.html', 'privacy', '', 'الخصوصية | الصفا', 'كيف تستخدم الصفا بيانات حسابك وطلباتك ومحادثات المساعد.', '', '', '', '', '', (ROOT / 'privacy/content.html').read_text()),
])

for path, page, body_class, title, description, eyebrow, heading, heading_en, intro, intro_en, main in pages:
    canonical = 'https://alsafa.online/' + (path.replace('index.html', '') if path.endswith('index.html') else path)
    introduction = '' if not heading else f'<section class="page-intro"><p class="eyebrow">{eyebrow}</p><h1 data-en="{heading_en}">{heading}</h1><p data-en="{intro_en}">{intro}</p></section>'
    document = f'''<!doctype html>
<html lang="ar" dir="rtl" data-page="{page}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>{title}</title><meta name="description" content="{description}"><meta name="theme-color" content="#ff5e52"><link rel="canonical" href="{canonical}"><meta property="og:type" content="website"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}"><meta property="og:url" content="{canonical}"><meta property="og:site_name" content="AL SAFA — صفا أبو صفا"><meta property="og:image" content="https://alsafa.online/assets/alsafa-logo-original.jpg"><meta name="twitter:card" content="summary_large_image"><link rel="icon" type="image/jpeg" href="/assets/alsafa-logo-original.jpg"><link rel="preload" href="/assets/fonts/noto-sans-arabic-bold.woff" as="font" type="font/woff" crossorigin><link rel="stylesheet" href="/storefront.css?v=accounts1"><link rel="stylesheet" href="/accounts.css?v=accounts1"><script defer src="/public-config.js?v=accounts1"></script><script defer src="/storefront.js?v=accounts1"></script><script defer src="/assets/vendor/supabase-2.120.0.js"></script><script defer src="/auth-client.js?v=accounts1"></script><script defer src="/account-ui.js?v=accounts1"></script><script defer src="/store.js?v=accounts1"></script><script defer src="/cms-public.js?v=accounts1"></script><script defer src="/agent-chat.js?v=accounts1"></script><script defer src="/assistant-ui.js?v=accounts1"></script></head>
<body class="{body_class}"><a class="skip-link" href="#content" data-en="Skip to content">انتقل إلى المحتوى</a>{header}<main id="content">{introduction}{main}</main>{footer}</body></html>'''
    target = ROOT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(document)
    print(path)
