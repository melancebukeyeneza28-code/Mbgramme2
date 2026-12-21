import express from 'express';
import { createClient } from '@supabase/supabase-js';

const router = express.Router();

// Initialize Supabase Client with Service Role Key
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Endpoint: POST /api/webhooks/kripicard
router.post('/kripicard', async (req, res) => {
    const event = req.body;

    // SECURITY NOTE: In production, verify the webhook signature here 
    // using your Kripicard webhook secret to ensure it came from them.

    console.log(`[Webhook Received] Event Type: ${event.type} for Card: ${event.card_id}`);

    try {
        switch (event.type) {
            case 'card.activated':
                await supabase
                    .from('user_cards')
                    .update({ status: 'active', updated_at: new Date() })
                    .eq('kripicard_id', event.card_id);
                break;

            case 'card.suspended':
                await supabase
                    .from('user_cards')
                    .update({ status: 'suspended', updated_at: new Date() })
                    .eq('kripicard_id', event.card_id);
                break;

            case 'transaction.created':
                await supabase
                    .from('card_transactions')
                    .insert({
                        card_id: event.card_id,
                        amount: event.amount,
                        merchant: event.merchant_name,
                        created_at: new Date()
                    });
                break;

            default:
                console.log(`Unhandled webhook event type: ${event.type}`);
        }

        // Always return a 200 OK so Kripicard knows you received the data
        return res.status(200).json({ received: true });

    } catch (error) {
        console.error('Failed to process webhook event:', error.message);
        return res.status(500).json({ error: 'Internal webhook processing failure' });
    }
});

export default router;

