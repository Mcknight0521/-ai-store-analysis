"""Keep the site asset links ordered without changing their cache versions."""
from pathlib import Path
import re


css_assets = [
    ("opspilot-rebuild.css", "15.0.1"),
    ("opspilot-ux-v16.css", "16.0.0"),
    ("opspilot-v17.css", "17.0.0"),
    ("opspilot-v17-fix.css", "17.2.0"),
    ("opspilot-print.css", "1.2.2"),
    ("opspilot-category.css", "1.0.1"),
    ("opspilot-compare.css", "1.0.0"),
]
js_assets = [
    ("opspilot-insights.js", "1.0.2"),
    ("fresh-category-map.js", "2026-11-30"),
    ("all-category-map.js", "2026-11"),
    ("opspilot-category.js", "1.0.4"),
    ("opspilot-compare.js", "1.0.0"),
    ("opspilot-known-import.js", "1.0.1"),
    ("opspilot-rebuild.js", "15.0.4"),
    ("opspilot-scrollfix.js", "15.0.4"),
    ("opspilot-ux-v16.js", "16.0.1"),
    ("opspilot-v17.js", "17.5.1"),
    ("opspilot-print.js", "1.1.1"),
    ("jspdf.umd.min.js", "2.5.2"),
    ("html2canvas.min.js", "1.4.1"),
    ("opspilot-pdf.js", "1.1.2"),
    ("opspilot-ppt.js", "1.1.1"),
]


def move_assets(markup, assets, old_names, pattern, template, closing):
    tags = []
    for filename, fallback in assets:
        match = re.search(pattern.format(name=re.escape(filename)), markup)
        version = match.group("version") if match else fallback
        tags.append(template.format(name=filename, version=version))
    names = "|".join(re.escape(name) for name in [*(name for name, _ in assets), *old_names])
    if closing == "</head>":
        markup = re.sub(r'\n?<link rel="stylesheet" href="assets/(?:' + names + r')\?v=[^"]+">', "", markup)
    else:
        markup = re.sub(r'\n?<script src="assets/(?:' + names + r')\?v=[^"]+"></script>', "", markup)
    return markup.replace(closing, "\n".join(tags) + "\n" + closing, 1)


if __name__ == "__main__":
    page = Path("index.html")
    html = page.read_text(encoding="utf-8")
    html = move_assets(
        html, css_assets,
        ["opspilot-v7.css", "opspilot-structure.css", "opspilot-display.css"],
        r'<link rel="stylesheet" href="assets/{name}\?v=(?P<version>[^"]+)">',
        '<link rel="stylesheet" href="assets/{name}?v={version}">',
        "</head>",
    )
    html = move_assets(
        html, js_assets, ["opspilot-v7.js", "opspilot-eventfix.js"],
        r'<script src="assets/{name}\?v=(?P<version>[^"]+)"></script>',
        '<script src="assets/{name}?v={version}"></script>',
        "</body>",
    )
    page.write_text(html, encoding="utf-8")
    print("OpsPilot asset links ordered and versioned")
