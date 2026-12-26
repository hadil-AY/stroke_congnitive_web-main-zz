CORE_DOMAINS = [
    {"id": "memory", "label": "الذاكرة", "englishLabel": "Memory"},
    {"id": "attention", "label": "الانتباه", "englishLabel": "Attention"},
    {"id": "reaction_speed", "label": "سرعة الاستجابة", "englishLabel": "Reaction speed"},
    {"id": "problem_solving", "label": "حل المشكلات", "englishLabel": "Problem solving"},
    {"id": "visual_perception", "label": "الإدراك البصري", "englishLabel": "Visual perception"},
]

DOMAIN_LABELS = {item["id"]: item["label"] for item in CORE_DOMAINS}
