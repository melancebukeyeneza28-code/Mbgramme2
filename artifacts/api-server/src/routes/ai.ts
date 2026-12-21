/**
 * AI Chat route — /api/ai/chat
 * Mbgramme AI financial assistant. Generates contextual responses and
 * stores each conversation in the `mb_ai_chats` Supabase table.
 */
import { Router } from "express";
import { supabaseAdmin as sb, supabaseReady, toSupabaseUuid, ensureSupabaseProfile } from "../lib/supabase.js";

const router = Router();

/* ── Knowledge base about Mbgramme ── */
const KB: { match: RegExp; answer: string }[] = [
  {
    match: /send|transfer|money|pay/i,
    answer: "💸 **Sending Money on Mbgramme**\n\n1. Go to Finance tab → tap **Send Money**\n2. Enter the recipient's phone number or Mbgramme ID\n3. Enter the amount (USD)\n4. Confirm with your 4-digit PIN\n\nTransfer fee: 1% of the amount. Funds arrive instantly for Mbgramme-to-Mbgramme transfers.",
  },
  {
    match: /exchange|rate|currency|convert|bif|rwa|kes|eur|gbp|usdt|btc/i,
    answer: "💱 **Exchange Rates (Mbgramme)**\n\nCurrent rates (USD base):\n• 1 USD = 2,900 BIF\n• 1 USD = 1,350 RWF\n• 1 USD = 130 KES\n• 1 EUR = 1.09 USD\n• 1 GBP = 1.27 USD\n• 1 USDT = 1 USD\n\nExchange fee: 2%. Use Finance → Exchange to convert currencies.",
  },
  {
    match: /card|visa|mastercard|virtual|debit/i,
    answer: "💳 **Mbgramme Virtual Cards**\n\nAvailable cards:\n• VISA Classic — $5.00 (min. funding $5)\n• MASTERCARD Classic — $6.00 (min. funding $5)\n• VISA Platinum — $12.00 (min. funding $10)\n\nTo apply: Finance → Virtual Cards → choose a tier → pay the card fee + initial funding.\n\nProcessing time: 24–48 hours.",
  },
  {
    match: /kyc|verify|verification|identity|document/i,
    answer: "✅ **KYC Verification on Mbgramme**\n\nWhy verify?\n• Unlock higher transfer limits\n• Access premium features\n• Get the Verified badge\n\nHow to verify:\n1. Go to Profile → KYC Verification\n2. Upload a clear photo of your national ID / passport\n3. Take a selfie\n4. Submit — reviewed within 24 hours\n\nNote: Verification is required for transfers above $500/day.",
  },
  {
    match: /fee|charge|cost|commission|percentage/i,
    answer: "📊 **Mbgramme Fee Schedule**\n\n• Deposit: 1%\n• Withdrawal: 1%\n• Exchange: 2%\n• Marketplace sale: 2%\n• Seller payout: 3%\n• Point conversion: 0.5%\n\nAll fees are automatically deducted at the time of transaction. No hidden charges.",
  },
  {
    match: /deposit|fund|top.?up|mobile.?money|mtn|airtel|lumicash/i,
    answer: "📱 **Depositing Funds**\n\nDeposits are currently unavailable because no payment provider is connected. Do not send money to an address or phone number shown by an older app version. A deposit is only credited after a real provider confirms the payment.",
  },
  {
    match: /partner|referral|refer|affiliate|commission|earn/i,
    answer: "🤝 **Mbgramme Partner Program**\n\nEarn commissions by referring friends!\n\n**Commission tiers:**\n• Bronze (0-10 referrals): 2%\n• Silver (10-50 referrals): 3%\n• Gold (50-200 referrals): 5%\n• Platinum (200+ referrals): 8%\n\nHow it works:\n1. Share your referral code from the Partner screen\n2. Friend signs up and completes KYC\n3. You earn a % on every transaction they make\n\nPayouts are processed weekly.",
  },
  {
    match: /wallet|balance|crypto|usdt|trc/i,
    answer: "👛 **Your Mbgramme Wallet**\n\nYou can view your current wallet balance in Finance. Deposits, transfers, and exchanges are unavailable until real payment and ledger processing are connected. Do not use any USDT deposit address from an older app version.",
  },
  {
    match: /marketplace|shop|product|sell|buy|escrow/i,
    answer: "🛒 **Mbgramme Marketplace**\n\nBuy and sell products globally with escrow protection!\n\n• Browse products in the Marketplace tab\n• Sellers can list products from Seller Dashboard\n• All payments go through escrow — funds released only on delivery\n• Marketplace sale fee: 2% | Seller payout fee: 3%\n\nGet a Gold Verified badge by completing KYC to build buyer trust.",
  },
  {
    match: /pin|reset|recover|forgot|password/i,
    answer: "🔐 **PIN Recovery**\n\nForgot your 4-digit PIN?\n\n1. On the PIN entry screen, tap **Forgot PIN**\n2. Submit a selfie + photo of your ID\n3. Admin reviews your request (usually within 24 hours)\n4. Once approved, you can set a new PIN\n\nAlternatively, contact support: melancebukeyeneza28@gmail.com",
  },
  {
    match: /support|help|contact|issue|problem|error/i,
    answer: "🆘 **Mbgramme Support**\n\nNeed help? Contact us:\n\n• 📧 Email: melancebukeyeneza28@gmail.com\n• 📱 WhatsApp: Available in app (Finance → Support)\n\n**Common issues:**\n• Transfer not received → check the reference number in your history\n• Card not working → contact support with your card number\n• KYC rejected → resubmit with clearer documents\n\nWe respond within 2 business hours.",
  },
];

interface FinanceContext {
  rates: { currency_code: string; rate_to_usd: number }[];
  fees: { transaction_type: string; fee_percentage: number; is_active: boolean }[];
  cards: { brand: string; card_level: string; selling_price: number; min_funding: number }[];
}

async function loadFinanceContext(): Promise<FinanceContext> {
  const [ratesRes, feesRes, cardsRes] = await Promise.all([
    sb.from("exchange_rates").select("currency_code,rate_to_usd").order("currency_code"),
    sb.from("admin_fees").select("transaction_type,fee_percentage,is_active").eq("is_active", true),
    sb.from("card_tiers").select("brand,card_level,selling_price,min_funding").eq("is_active", true),
  ]);
  return {
    rates: (ratesRes.data ?? []) as FinanceContext["rates"],
    fees: (feesRes.data ?? []) as FinanceContext["fees"],
    cards: (cardsRes.data ?? []) as FinanceContext["cards"],
  };
}

function generateAnswer(message: string, context: FinanceContext): string {
  const msg = message.toLowerCase();

  if (/exchange|rate|currency|convert|bif|rwa|kes|eur|gbp|usdt|btc/i.test(msg) && context.rates.length > 0) {
    const rates = context.rates
      .filter((r) => r.currency_code !== "USD")
      .slice(0, 12)
      .map((r) => `• 1 USD = ${Number(r.rate_to_usd).toLocaleString()} ${r.currency_code}`)
      .join("\n");
    return `💱 **Live Exchange Rates**\n\n${rates}\n\nRates are read from Mbgramme's live exchange_rates table. Use Finance → Exchange to convert currencies.`;
  }

  if (/card|visa|mastercard|virtual|debit/i.test(msg) && context.cards.length > 0) {
    const cards = context.cards
      .map((c) => `• ${c.brand} ${c.card_level} — $${Number(c.selling_price).toFixed(2)} (min. load $${Number(c.min_funding).toFixed(2)})`)
      .join("\n");
    return `💳 **Available Virtual Cards**\n\n${cards}\n\nTo apply, open Finance → Virtual Cards and choose a tier.`;
  }

  if (/fee|charge|cost|commission|percentage/i.test(msg) && context.fees.length > 0) {
    const fees = context.fees
      .map((f) => `• ${f.transaction_type.replace(/_/g, " ")}: ${Number(f.fee_percentage)}%`)
      .join("\n");
    return `📊 **Live Mbgramme Fees**\n\n${fees}\n\nFees are read from the active admin_fees records and are applied at checkout or transaction time.`;
  }

  // Try knowledge base
  for (const entry of KB) {
    if (entry.match.test(msg)) {
      return entry.answer;
    }
  }

  // Greeting
  if (/^(hi|hello|hey|bonjour|salut|muraho|karibu|sawa|oya|amahoro)/i.test(msg.trim())) {
    return "👋 Hello! I'm Mbgramme AI, your personal financial assistant.\n\nI can help you with:\n• Sending & receiving money\n• Exchange rates\n• Virtual cards\n• KYC verification\n• Deposits & withdrawals\n• Marketplace & escrow\n• Partner program\n\nWhat would you like to know?";
  }

  // Thank you
  if (/thank|merci|murakoze|asante/i.test(msg)) {
    return "You're welcome! 😊 Is there anything else I can help you with?";
  }

  // Default
  return `I'm not sure I have a specific answer for that. Here are some things I can help with:\n\n• 💸 Sending money\n• 💱 Exchange rates\n• 💳 Virtual cards\n• ✅ KYC verification\n• 📱 Mobile money deposits\n• 🤝 Partner program\n• 🛒 Marketplace\n• 🔐 PIN recovery\n\nPlease try rephrasing your question, or contact support at melancebukeyeneza28@gmail.com`;
}

/** POST /api/ai/chat */
router.post("/chat", async (req, res) => {
  const { userId, message } = req.body as { userId?: string; message?: string };
  if (!message?.trim()) {
    res.status(400).json({ error: "message required" }); return;
  }

  let context: FinanceContext = { rates: [], fees: [], cards: [] };
  if (supabaseReady) {
    try {
      context = await loadFinanceContext();
    } catch {
      // The assistant can still answer general help questions if a table is unavailable.
    }
  }
  const answer = generateAnswer(message.trim(), context);

  // Save to Supabase mb_ai_chats if user is provided and Supabase is ready
  if (userId && supabaseReady) {
    try {
      await ensureSupabaseProfile(userId);
      await sb
        .from("mb_ai_chats")
        .insert({
          user_id: toSupabaseUuid(userId),
          user_query: message.trim(),
          ai_response: answer,
        });
    } catch {
      // Non-fatal — still return the answer
    }
  }

  res.json({ answer, query: message.trim() });
});

export default router;
