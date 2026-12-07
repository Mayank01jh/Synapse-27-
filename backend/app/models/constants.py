"""Reference data shared by the API and the frontend (served from /meta)."""

ROLES = ("sponsor", "organizer", "admin")

ENTITY_TYPES: dict[str, str] = {
    "company": "Company (Private or Public Limited)",
    "section8_company": "Section 8 company (non-profit)",
    "llp": "Limited Liability Partnership (LLP)",
    "partnership_firm": "Partnership firm",
    "proprietorship": "Proprietorship",
    "individual": "Individual",
    "huf": "Hindu Undivided Family (HUF)",
    "trust": "Trust",
    "society": "Society",
    "educational_institution": "College, university or school",
    "aop_boi": "Association, club or body of individuals",
    "government_body": "Government body or PSU",
    "other": "Other",
}

# Entities that are "body corporate" for GST purposes (they charge GST themselves as suppliers).
BODY_CORPORATE = {"company", "section8_company", "llp"}
# Recipients for whom sponsorship from a non-body-corporate supplier falls under reverse charge.
RCM_RECIPIENTS = BODY_CORPORATE | {"partnership_firm"}
# Entities taxed like an individual for the lower TDS rate on contract payments.
INDIVIDUAL_LIKE = {"individual", "huf", "proprietorship"}

# 4th character of a PAN encodes the holder type. Used as a sanity check, not a hard rule.
PAN_TYPE_HINT: dict[str, set[str]] = {
    "company": {"C"},
    "section8_company": {"C"},
    "llp": {"F"},
    "partnership_firm": {"F"},
    "proprietorship": {"P"},
    "individual": {"P"},
    "huf": {"H"},
    "trust": {"T"},
    "society": {"A", "T", "B"},
    "aop_boi": {"A", "B", "T"},
    "educational_institution": {"T", "A", "C", "G", "J", "L", "B"},
    "government_body": {"G", "L", "J", "C"},
}

ORGANIZER_KINDS: dict[str, str] = {
    "college_university": "College or university",
    "student_club": "Student club or society",
    "ngo": "NGO or charitable trust",
    "society_trust": "Society or trust",
    "professional_body": "Professional or industry body",
    "community_leader": "Community or youth leader",
    "startup_community": "Startup or developer community",
    "other": "Other",
}

EVENT_CATEGORIES = [
    "Technology",
    "Cultural and fest",
    "Music and arts",
    "Sports and fitness",
    "Business and entrepreneurship",
    "Social impact",
    "Education and academic",
    "Environment",
    "Health and wellness",
    "Gaming and esports",
    "Community and leadership",
    "Other",
]

SPONSOR_SECTORS = [
    "FMCG and food",
    "Banking and fintech",
    "Technology and software",
    "Education and edtech",
    "Retail and e-commerce",
    "Media and entertainment",
    "Automobile",
    "Healthcare",
    "Real estate",
    "Travel and hospitality",
    "Telecom",
    "Manufacturing",
    "Other",
]

# GST state codes (first two digits of a GSTIN).
STATES: dict[str, str] = {
    "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka",
    "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
    "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
}  # fmt: skip

CANCELLATION_POLICIES: dict[str, str] = {
    "standard": "Standard: full refund 30+ days before the event, 50% refund 15 to 29 days before, none after",
    "flexible": "Flexible: full refund up to 15 days before the event, none after",
    "strict": "Strict: non-refundable once signed, except where the Organiser cancels or defaults",
}

STAMP_BORNE_BY = {"organizer": "Organiser", "sponsor": "Sponsor", "equally": "Shared equally"}

MEETING_MODES = ("video", "in_person", "phone")
