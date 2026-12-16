export const NODE_TYPES = {
  person: {
    icon: "person",
    color: "green",
    quick: true,
    fields: ["fullName", "aliases", "dateOfBirth", "nationality", "occupation"]
  },
  alias: {
    icon: "alias",
    color: "green",
    fields: ["aliases", "aliasOf"]
  },
  username: {
    icon: "username",
    color: "green",
    quick: true,
    fields: ["handle", "platform"]
  },
  email: {
    icon: "email",
    color: "green",
    quick: true,
    fields: ["address", "provider"]
  },
  phone: {
    icon: "phone",
    color: "amber",
    quick: true,
    fields: ["number", "country", "carrier"],
    ltr: ["number"]
  },
  social: {
    icon: "social",
    color: "indigo",
    quick: true,
    fields: ["platform", "handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  facebook: {
    icon: "facebook",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  instagram: {
    icon: "instagram",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  x: {
    icon: "x",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  reddit: {
    icon: "reddit",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  telegram: {
    icon: "telegram",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  tiktok: {
    icon: "tiktok",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  linkedin: {
    icon: "linkedin",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  discord: {
    icon: "discord",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  github: {
    icon: "github",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  youtube: {
    icon: "youtube",
    color: "indigo",
    brand: true,
    fields: ["handle", "profileUrl"],
    ltr: ["handle", "profileUrl"]
  },
  photo: {
    icon: "photo",
    color: "rose",
    quick: true,
    fields: ["image", "caption"]
  },
  photos: {
    icon: "photos",
    color: "rose",
    quick: true,
    fields: ["images", "caption"]
  },
  video: {
    icon: "video",
    color: "rose",
    fields: ["caption", "url"],
    ltr: ["url"]
  },
  bitcoin: {
    icon: "bitcoin",
    color: "gold",
    quick: true,
    fields: ["address", "network"],
    ltr: ["address"]
  },
  crypto: {
    icon: "crypto",
    color: "gold",
    fields: ["asset", "address", "network"],
    ltr: ["address"]
  },
  bank: {
    icon: "bank",
    color: "gold",
    fields: ["institution", "accountNumber"],
    ltr: ["accountNumber"]
  },
  transaction: {
    icon: "transaction",
    color: "gold",
    fields: ["txid", "amount", "currency"],
    ltr: ["txid", "amount"]
  },
  location: {
    icon: "location",
    color: "amber",
    quick: true,
    fields: ["address", "city", "country"]
  },
  geo: {
    icon: "geo",
    color: "amber",
    quick: true,
    fields: ["latitude", "longitude"],
    ltr: ["latitude", "longitude"]
  },
  domain: {
    icon: "domain",
    color: "teal",
    quick: true,
    fields: ["domain"],
    ltr: ["domain"]
  },
  website: {
    icon: "website",
    color: "teal",
    fields: ["url"],
    ltr: ["url"]
  },
  ip: {
    icon: "ip",
    color: "teal",
    quick: true,
    fields: ["address", "asn"],
    ltr: ["address", "asn"]
  },
  device: {
    icon: "device",
    color: "teal",
    fields: ["identifier", "os"]
  },
  breach: {
    icon: "breach",
    color: "red",
    fields: ["breachName", "breachDate"]
  },
  organization: {
    icon: "organization",
    color: "purple",
    quick: true,
    fields: ["orgType", "country", "website"],
    ltr: ["website"]
  },
  group: {
    icon: "group",
    color: "purple",
    fields: ["groupType", "platform"]
  },
  document: {
    icon: "document",
    color: "slate",
    fields: ["filename", "url"],
    ltr: ["url"]
  },
  note: {
    icon: "note",
    color: "slate",
    quick: true,
    fields: []
  },
  vehicle: {
    icon: "vehicle",
    color: "slate",
    fields: ["plate", "model", "color"],
    ltr: ["plate"]
  },
  event: {
    icon: "event",
    color: "purple",
    fields: ["date", "venue"]
  },
  custom: {
    icon: "custom",
    color: "slate",
    fields: []
  }
};

export const QUICK_TYPES = [
  "person",
  "email",
  "phone",
  "username",
  "social",
  "photo",
  "photos",
  "bitcoin",
  "location",
  "geo",
  "domain",
  "ip",
  "organization",
  "note"
];

export const EXTRA_GROUPS = [
  {
    key: "identity",
    types: ["alias"]
  },
  {
    key: "social",
    types: ["facebook", "instagram", "x", "reddit", "telegram", "tiktok", "linkedin", "discord", "github", "youtube"]
  },
  {
    key: "finance",
    types: ["crypto", "bank", "transaction"]
  },
  {
    key: "digital",
    types: ["website", "device", "breach", "document"]
  },
  {
    key: "assets",
    types: ["video", "vehicle"]
  },
  {
    key: "entities",
    types: ["group", "event", "custom"]
  }
];

export const RELATIONS = [
  "relatedTo",
  "owns",
  "uses",
  "memberOf",
  "locatedAt",
  "contacted",
  "follows",
  "associatedWith",
  "worksFor",
  "familyOf",
  "aliasOf"
];

export const NODE_COLORS = {
  green: "#4b9e62",
  amber: "#c9872f",
  gold: "#b6932d",
  indigo: "#5f7bc4",
  rose: "#bd6f86",
  teal: "#348f88",
  purple: "#7b69b6",
  slate: "#737c87",
  red: "#c45959"
};

export function nodeType(type) {
  return NODE_TYPES[type] || NODE_TYPES.custom;
}

export function typeLabel(type) {
  return `node.${NODE_TYPES[type] ? type : "custom"}`;
}

export function fieldIsLtr(type, field) {
  const config = nodeType(type);
  return Array.isArray(config.ltr) && config.ltr.includes(field);
}
