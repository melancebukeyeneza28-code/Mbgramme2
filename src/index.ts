  import { createClient } from '@supabase/supabase-js';
// Initialize the secure client inside your main engine file
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || '';
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Define the data structure the vocal AI engine extracts from the user
export interface AIAgentCommand {
  intent: 'SEND_MONEY' | 'CHECK_PRICE' | 'UNKNOWN';
  recipientName?: string;
  amount?: number;
  itemName?: string;
}

export interface AgentResponse {
  success: boolean;
  message: string;
  triggerPinInput?: boolean;
}

/**
 * Main Entry Point: handleAIBrainCommand
 * Processes vocal intentions and updates/reads your Supabase tables
 */
export async function handleAIBrainCommand(
  aiPayload: AIAgentCommand, 
  userSecurePin?: string
): Promise<AgentResponse> {
  try {
    
    // 1. INTENT: Send Money / Transfer Funds
    if (aiPayload.intent === 'SEND_MONEY') {
      // Check if the PIN hasn't been collected yet from the frontend popup
      if (!userSecurePin) {
        return { 
          success: true, 
          message: `I found a request to send money to ${aiPayload.recipientName}. Please enter your 4-digit security PIN to confirm.`, 
          triggerPinInput: true 
        };
      }

      // Execute the secure database stored procedure
      const { data, error } = await supabase.rpc('voice_execute_transfer', {
        p_sender_id: supabase.auth.user()?.id,
        p_receiver_name: aiPayload.recipientName,
        p_amount: aiPayload.amount,
        p_provided_pin: userSecurePin
      });

      if (error) throw error;
      return { success: true, message: data };
    }

    // 2. INTENT: Check Inventory Prices
    if (aiPayload.intent === 'CHECK_PRICE') {
      const { data, error } = await supabase
        .from('products')
        .select('price, stock_quantity')
        .ilike('name', `%${aiPayload.itemName}%`)
        .single();

      if (error || !data) {
        return { 
          success: false, 
          message: `I searched the inventory data but could not find any items matching "${aiPayload.itemName}".` 
        };
      }

      return { 
        success: true, 
        message: `The current price for ${aiPayload.itemName} is ${data.price} Francs. We have ${data.stock_quantity} units remaining in stock.` 
      };
    }

    // 3. FALLBACK: Command Not Recognized
    return { 
      success: false, 
      message: "I understand your speech patterns, but that specific request falls outside my financial app capabilities right now." 
    };

  } catch (error: any) {
    console.error("AI Brain core processing execution failure:", error.message);
    return { 
      success: false, 
      message: "A system ledger error occurred while connecting to the database infrastructure." 
    };
  }
}
