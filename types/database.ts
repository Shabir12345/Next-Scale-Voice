export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      agents: {
        Row: {
          id: string;
          name: string;
          system_prompt: string;
          voice_style: Json;
          tools: Json[];
          client_id: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          system_prompt: string;
          voice_style?: Json;
          tools?: Json[];
          client_id?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<Database["public"]["Tables"]["agents"]["Row"], "id">>;
        Relationships: [
          {
            foreignKeyName: "agents_client_id_fkey";
            columns: ["client_id"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agents_created_by_fkey";
            columns: ["created_by"];
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      interactions: {
        Row: {
          id: string;
          agent_id: string;
          created_at: string;
          input_text: string;
          output_text: string;
          tool_used: string | null;
          metadata: Json | null;
        };
        Insert: {
          id?: string;
          agent_id: string;
          created_at?: string;
          input_text: string;
          output_text: string;
          tool_used?: string | null;
          metadata?: Json | null;
        };
        Update: Partial<Omit<Database["public"]["Tables"]["interactions"]["Row"], "id">>;
        Relationships: [
          {
            foreignKeyName: "interactions_agent_id_fkey";
            columns: ["agent_id"];
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
        ];
      };
      tools: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          config: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          config?: Json | null;
          created_at?: string;
        };
        Update: Partial<Omit<Database["public"]["Tables"]["tools"]["Row"], "id">>;
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          role: "developer" | "client";
          display_name: string | null;
          email: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          role: "developer" | "client";
          display_name?: string | null;
          email?: string | null;
          created_at?: string;
        };
        Update: Partial<Omit<Database["public"]["Tables"]["profiles"]["Row"], "id">>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

