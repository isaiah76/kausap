import {
  Sparkles,
  BookOpenText,
  ShieldCheck,
  MessageSquare,
} from "lucide-react";

export const NAV_LINKS = [
  { label: "Skills", href: "#skills" },
  { label: "How it works", href: "#how-it-works" },
  { label: "FAQ", href: "#faq" },
];

export const SKILLS = [
  {
    title: "Custom persona",
    icon: Sparkles,
    copy: "Set its name, personality, and boundaries so it talks the way your business does.",
  },
  {
    title: "Product catalog",
    icon: BookOpenText,
    copy: "Add your price list or product catalog so it can answer questions about products, prices, and available options.",
  },
  {
    title: "FAQs & policies",
    icon: ShieldCheck,
    copy: "Let it handle common questions about shipping, returns, business hours, and other important details.",
  },
  {
    title: "Human handoff",
    icon: MessageSquare,
    copy: "When a customer needs more help, the conversation can be passed directly to you or your team.",
  },
];

export const STEPS = [
  {
    n: "01",
    title: "Connect your Page",
    copy: "Connect your Social Page to get started. No coding or technical setup required.",
  },
  {
    n: "02",
    title: "Set up your assistant",
    copy: "Add your business information, choose how it should respond, and configure what it can help with.",
  },
  {
    n: "03",
    title: "Start receiving messages",
    copy: "Your assistant can start responding to customer messages while you handle conversations that need your attention.",
  },
];

export const HERO_CHAT_DEMO = [
  { from: "in", text: "Hello! Do you have the Classic Hoodie in black?" },
  {
    from: "out",
    text: "Yes! The Classic Hoodie is available in black.",
  },
  { from: "in", text: "How much is it?" },
  {
    from: "out",
    text: "It's $45. We currently have sizes S through XL available.",
  },
  { from: "in", text: "Sweet!" },
];

export const FAQS = [
  {
    q: "Do I need coding skills to set up Kausap?",
    a: "Not at all. Connect your Facebook Page or Instagram account, provide your business information or catalog, and Kausap can start handling customer conversations right away.",
  },
  {
    q: "What languages does Kausap support?",
    a: "Kausap can communicate naturally in English and multiple languages, adapting its responses to the language and communication style your customers use.",
  },
  {
    q: "How does Kausap know my products and prices?",
    a: "Upload your catalogs, menus, price lists, or other business information. Kausap uses this knowledge to provide accurate answers about your products, pricing, and availability.",
  },
  {
    q: "What happens when a customer needs human assistance?",
    a: "Kausap can recognize conversations that require human attention and seamlessly hand them off to your team, so customers can get the help they need without starting over.",
  },
  {
    q: "Can I still reply to customers manually?",
    a: "Absolutely. You and your team can step into any Messenger or Instagram conversation at any time. Kausap automatically gets out of the way when a team member takes over.",
  },
  {
    q: "How long does it take to get started?",
    a: "You can be up and running in minutes. Connect your account, describe your business and instructions, then test your assistant with real conversations.",
  },
  {
    q: "Can Kausap handle conversations across my social channels?",
    a: "Yes. Kausap can connect to supported messaging channels and manage customer inquiries from a centralized AI assistant, helping you respond faster without manually monitoring every conversation.",
  },
  {
    q: "Can I customize the assistant's personality?",
    a: "Completely. Define its name, tone, communication style, response guidelines, emoji usage, and topics it should avoid. Your assistant can be tailored to match your brand.",
  },
  {
    q: "Is there a limit to how many messages Kausap can handle?",
    a: "The Starter plan includes 300 automated conversations per month. The Pro plan removes the conversation limit for businesses that need higher volume.",
  },
  {
    q: "Is my customer and business data secure?",
    a: "Yes. Kausap uses secure infrastructure and official Meta APIs to process conversations while following industry-standard data protection practices.",
  },
];

export const PRICING_PLANS = [
  {
    id: "starter",
    price: "₱0",
    name: "Free",
    description: "Only meant for testing.",
    features: [
      "Limited access to playground",
      "Basic AI Agent",
      "Limited AI Messages",
      "Basic Personality & Knowledge setup",
      "Basic Response Speed",
    ],
    cta: "Start Free",
    popular: false,
  },
  {
    id: "pro",
    price: "₱700",
    period: "per month",
    name: "Pro",
    description: "For businesses ready to start with automated chat.",
    features: [
      "Connect your Social Pages",
      "Up to 10,000 AI Messages / month",
      "Full AI Agent & Persona Customization",
      "Full Chat History & Conversation Logs",
      "Access to playground",
      "Priority Response Speed & High Availability",
      "Multilingual Support (Auto-detect)",
    ],
    cta: "Upgrade to Pro",
    popular: true,
  },
];
