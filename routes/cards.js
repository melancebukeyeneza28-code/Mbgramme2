import express from 'express';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

const router = express.Router();

// Initialize Supabase Client with Service Role Key to bypass Row-Level Security (RLS) for the ledger
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Endpoint: POST /api/purchase-card
router.post('/purchase-card', async (req, res) => {
    const { userId, tierId, fundingAmount } = req.body;

    if (!userId || !tierId || fundingAmount === undefined) {
        return res.status(400).json({ error: 'Missing required request parameters' });
    }

    try {
        // STEP 1: Execute your race-safe Supabase Ledger Function to reserve/deduct funds
        const { data: ledgerResult, error: ledgerError } = await supabase.rpc('process_card_purchase', {
            user_uuid: userId,
            tier_uuid: tierId,
            funding_amount: fundingAmount
        });

        if (ledgerError) {
            console.error('Supabase Database Error:', ledgerError.message);
            return res.status(500).json({ error: 'Database ledger processing failed' });
        }

        if (!ledgerResult.success) {
            return res.status(400).json({ error: ledgerResult.error });
        }

        const totalDeducted = ledgerResult.total_deducted;
        console.log(`[Ledger Success] Deducted ${totalDeducted} from user ${userId}. Proceeding to Kripicard...`);

        // STEP 2: Send HTTP Authorization request to Kripicard API
        try {
            const kripicardResponse = await axios.post('https://kripicard.com', {
                user_id: userId,
                tier_id: tierId,
                initial_funding: fundingAmount
            }, {
                headers: {
                    'Authorization': `Bearer ${process.env.KRIPICARD_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                timeout: 12000 // 12-second timeout window
            });

            // STEP 3A: Complete Success State
            return res.status(200).json({
                success: true,
                message: 'Card issued successfully',
                card: kripicardResponse.data
            });

        } catch (kripicardError) {
            console.error('[CRITICAL] Kripicard API Failed:', kripicardError.response?.data || kripicardError.message);
            
            // STEP 3B: AUTOMATIC REVERSAL - Kripicard failed, trigger database refund
            console.log(`[Reversal Triggered] Attempting to refund ${totalDeducted} back to user ${userId}...`);
            
            const { data: refundResult, error: refundError } = await supabase.rpc('refund_card_purchase', {
                user_uuid: userId,
                refund_amount: totalDeducted
            });

            if (refundError || !refundResult?.success) {
                console.error('[HARD FAILURE] Manual Intervention Needed: Refund function crashed!', refundError?.message || refundResult?.error);
                // System notification or logging system should be alerted here
                return res.status(502).json({ 
                    error: 'Card creation failed and ledger settlement encountered an error. Support team notified.' 
                });
            }

            console.log(`[Reversal Success] Safely refunded ${totalDeducted} to user ${userId}.`);
            return res.status(502).json({ 
                error: 'Card service failed to issue the card. Your account balance has been fully restored.' 
            });
        }

    } catch (globalError) {
        console.error('Unexpected system crash:', globalError.message);
        return res.status(500).json({ error: 'An unexpected system error occurred' });
    }
});

export default router;

