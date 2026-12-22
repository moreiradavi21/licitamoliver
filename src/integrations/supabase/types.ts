export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      agente_eventos: {
        Row: {
          acao: string
          agente: string
          created_at: string
          descricao: string
          detalhes: NonNullable<Json>
          id: string
          opportunity_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          agente: string
          created_at?: string
          descricao?: string
          detalhes?: NonNullable<Json>
          id?: string
          opportunity_id?: string | null
          user_id: string
        }
        Update: {
          acao?: string
          agente?: string
          created_at?: string
          descricao?: string
          detalhes?: NonNullable<Json>
          id?: string
          opportunity_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agente_eventos_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      agentes_config: {
        Row: {
          iniciado_em: string | null
          radar_automatico: boolean
          ultima_execucao: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          iniciado_em?: string | null
          radar_automatico?: boolean
          ultima_execucao?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          iniciado_em?: string | null
          radar_automatico?: boolean
          ultima_execucao?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cotacao_itens: {
        Row: {
          cotacao_id: string
          created_at: string
          id: string
          marca_modelo: string | null
          opportunity_item_id: string
          preco_unitario: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cotacao_id: string
          created_at?: string
          id?: string
          marca_modelo?: string | null
          opportunity_item_id: string
          preco_unitario: number
          user_id: string
        }
        Update: {
          cotacao_id?: string
          created_at?: string
          id?: string
          marca_modelo?: string | null
          opportunity_item_id?: string
          preco_unitario?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_itens_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_itens_opportunity_item_id_fkey"
            columns: ["opportunity_item_id"]
            isOneToOne: false
            referencedRelation: "opportunity_items"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacoes: {
        Row: {
          canal: string
          created_at: string
          enviada_em: string | null
          envio_automatico: boolean
          erro_envio: string | null
          frete: number
          id: string
          mensagem: string
          observacoes: string | null
          opportunity_id: string
          prazo_entrega_dias: number | null
          respondida_em: string | null
          status: string
          supplier_id: string
          updated_at: string
          user_id: string
          wa_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          canal?: string
          created_at?: string
          enviada_em?: string | null
          envio_automatico?: boolean
          erro_envio?: string | null
          frete?: number
          id?: string
          mensagem?: string
          observacoes?: string | null
          opportunity_id: string
          prazo_entrega_dias?: number | null
          respondida_em?: string | null
          status?: string
          supplier_id: string
          updated_at?: string
          user_id: string
          wa_message_id?: string | null
        }
        Update: {
          canal?: string
          created_at?: string
          enviada_em?: string | null
          envio_automatico?: boolean
          erro_envio?: string | null
          frete?: number
          id?: string
          mensagem?: string
          observacoes?: string | null
          opportunity_id?: string
          prazo_entrega_dias?: number | null
          respondida_em?: string | null
          status?: string
          supplier_id?: string
          updated_at?: string
          user_id?: string
          wa_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotacoes_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacoes_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      document_analyses: {
        Row: {
          attention: NonNullable<Json>
          created_at: string
          extracted: NonNullable<Json>
          favorable: NonNullable<Json>
          file_name: string
          id: string
          opportunity_id: string | null
          risks: NonNullable<Json>
          summary: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attention?: NonNullable<Json>
          created_at?: string
          extracted?: NonNullable<Json>
          favorable?: NonNullable<Json>
          file_name: string
          id?: string
          opportunity_id?: string | null
          risks?: NonNullable<Json>
          summary?: string | null
          user_id: string
        }
        Update: {
          attention?: NonNullable<Json>
          created_at?: string
          extracted?: NonNullable<Json>
          favorable?: NonNullable<Json>
          file_name?: string
          id?: string
          opportunity_id?: string | null
          risks?: NonNullable<Json>
          summary?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_analyses_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores_nichos: {
        Row: {
          created_at: string
          fornecedor_id: string
          id: string
          micro_nicho_id: string | null
          nicho_id: string
          subnicho_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fornecedor_id: string
          id?: string
          micro_nicho_id?: string | null
          nicho_id: string
          subnicho_id?: string | null
        }
        Update: {
          created_at?: string
          fornecedor_id?: string
          id?: string
          micro_nicho_id?: string | null
          nicho_id?: string
          subnicho_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_nichos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_nichos_micro_nicho_id_fkey"
            columns: ["micro_nicho_id"]
            isOneToOne: false
            referencedRelation: "micro_nichos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_nichos_nicho_id_fkey"
            columns: ["nicho_id"]
            isOneToOne: false
            referencedRelation: "nichos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_nichos_subnicho_id_fkey"
            columns: ["subnicho_id"]
            isOneToOne: false
            referencedRelation: "subnichos"
            referencedColumns: ["id"]
          },
        ]
      }
      item_supplier_prices: {
        Row: {
          created_at: string
          delivery_days: number | null
          freight: number
          id: string
          item_id: string
          notes: string | null
          price: number
          quoted_at: string
          role: string
          stock_confirmed: boolean
          supplier_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_days?: number | null
          freight?: number
          id?: string
          item_id: string
          notes?: string | null
          price?: number
          quoted_at?: string
          role?: string
          stock_confirmed?: boolean
          supplier_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          delivery_days?: number | null
          freight?: number
          id?: string
          item_id?: string
          notes?: string | null
          price?: number
          quoted_at?: string
          role?: string
          stock_confirmed?: boolean
          supplier_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_supplier_prices_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_supplier_prices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          avg_margin: number | null
          brand: string | null
          category: string | null
          created_at: string
          gtin: string | null
          historic_cost: number | null
          id: string
          manufacturer_code: string | null
          max_price: number | null
          min_price: number | null
          model: string | null
          name: string
          ncm: string | null
          notes: string | null
          specs: string | null
          updated_at: string
          user_id: string
          won_before: boolean
        }
        ComputedFields: never
        Insert: {
          avg_margin?: number | null
          brand?: string | null
          category?: string | null
          created_at?: string
          gtin?: string | null
          historic_cost?: number | null
          id?: string
          manufacturer_code?: string | null
          max_price?: number | null
          min_price?: number | null
          model?: string | null
          name: string
          ncm?: string | null
          notes?: string | null
          specs?: string | null
          updated_at?: string
          user_id: string
          won_before?: boolean
        }
        Update: {
          avg_margin?: number | null
          brand?: string | null
          category?: string | null
          created_at?: string
          gtin?: string | null
          historic_cost?: number | null
          id?: string
          manufacturer_code?: string | null
          max_price?: number | null
          min_price?: number | null
          model?: string | null
          name?: string
          ncm?: string | null
          notes?: string | null
          specs?: string | null
          updated_at?: string
          user_id?: string
          won_before?: boolean
        }
        Relationships: []
      }
      micro_nichos: {
        Row: {
          created_at: string
          id: string
          nome: string
          subnicho_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          subnicho_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          subnicho_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "micro_nichos_subnicho_id_fkey"
            columns: ["subnicho_id"]
            isOneToOne: false
            referencedRelation: "subnichos"
            referencedColumns: ["id"]
          },
        ]
      }
      nichos: {
        Row: {
          created_at: string
          id: string
          nome: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      opportunities: {
        Row: {
          agency: string | null
          archived_at: string | null
          classification: string
          created_at: string
          delivery_days: number | null
          delivery_place: string | null
          dispute_at: string | null
          documents_pending: boolean
          estimated_profit: number | null
          estimated_value: number | null
          id: string
          micro_nicho_id: string | null
          modalidade_id: string | null
          nicho_id: string | null
          notes: string | null
          number: string
          origem: string
          payment_days: number | null
          platform: string | null
          pncp_id: string | null
          process_url: string | null
          published_at: string | null
          realized_profit: number | null
          status: string
          subnicho_id: string | null
          supplier_confirmed: boolean
          traffic_light: string
          triagem_ia: string | null
          triagem_motivo: string | null
          uasg: string | null
          updated_at: string
          user_id: string
          won_value: number | null
        }
        ComputedFields: never
        Insert: {
          agency?: string | null
          archived_at?: string | null
          classification?: string
          created_at?: string
          delivery_days?: number | null
          delivery_place?: string | null
          dispute_at?: string | null
          documents_pending?: boolean
          estimated_profit?: number | null
          estimated_value?: number | null
          id?: string
          micro_nicho_id?: string | null
          modalidade_id?: string | null
          nicho_id?: string | null
          notes?: string | null
          number: string
          origem?: string
          payment_days?: number | null
          platform?: string | null
          pncp_id?: string | null
          process_url?: string | null
          published_at?: string | null
          realized_profit?: number | null
          status?: string
          subnicho_id?: string | null
          supplier_confirmed?: boolean
          traffic_light?: string
          triagem_ia?: string | null
          triagem_motivo?: string | null
          uasg?: string | null
          updated_at?: string
          user_id: string
          won_value?: number | null
        }
        Update: {
          agency?: string | null
          archived_at?: string | null
          classification?: string
          created_at?: string
          delivery_days?: number | null
          delivery_place?: string | null
          dispute_at?: string | null
          documents_pending?: boolean
          estimated_profit?: number | null
          estimated_value?: number | null
          id?: string
          micro_nicho_id?: string | null
          modalidade_id?: string | null
          nicho_id?: string | null
          notes?: string | null
          number?: string
          origem?: string
          payment_days?: number | null
          platform?: string | null
          pncp_id?: string | null
          process_url?: string | null
          published_at?: string | null
          realized_profit?: number | null
          status?: string
          subnicho_id?: string | null
          supplier_confirmed?: boolean
          traffic_light?: string
          triagem_ia?: string | null
          triagem_motivo?: string | null
          uasg?: string | null
          updated_at?: string
          user_id?: string
          won_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "opportunities_micro_nicho_id_fkey"
            columns: ["micro_nicho_id"]
            isOneToOne: false
            referencedRelation: "micro_nichos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunities_nicho_id_fkey"
            columns: ["nicho_id"]
            isOneToOne: false
            referencedRelation: "nichos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunities_subnicho_id_fkey"
            columns: ["subnicho_id"]
            isOneToOne: false
            referencedRelation: "subnichos"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_items: {
        Row: {
          created_at: string
          description: string
          freight: number
          id: string
          item_id: string | null
          opportunity_id: string
          other_costs: number
          proposed_price: number
          quantity: number
          risk_reserve: number
          stock_confirmed: boolean
          supplier_id: string | null
          taxes: number
          unit_cost: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          freight?: number
          id?: string
          item_id?: string | null
          opportunity_id: string
          other_costs?: number
          proposed_price?: number
          quantity?: number
          risk_reserve?: number
          stock_confirmed?: boolean
          supplier_id?: string | null
          taxes?: number
          unit_cost?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string
          freight?: number
          id?: string
          item_id?: string | null
          opportunity_id?: string
          other_costs?: number
          proposed_price?: number
          quantity?: number
          risk_reserve?: number
          stock_confirmed?: boolean
          supplier_id?: string | null
          taxes?: number
          unit_cost?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_items_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_items_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          company: string | null
          created_at: string
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      radar_buscas: {
        Row: {
          analise_automatica: boolean
          ativo: boolean
          created_at: string
          excluir: string[]
          id: string
          modalidades: string[]
          nicho_id: string | null
          nome: string
          proximo_passo: number
          so_materiais: boolean
          termos: string[]
          ufs: string[]
          ultima_execucao: string | null
          updated_at: string
          user_id: string
          valor_maximo: number | null
          valor_minimo: number | null
        }
        ComputedFields: never
        Insert: {
          analise_automatica?: boolean
          ativo?: boolean
          created_at?: string
          excluir?: string[]
          id?: string
          modalidades?: string[]
          nicho_id?: string | null
          nome: string
          proximo_passo?: number
          so_materiais?: boolean
          termos?: string[]
          ufs?: string[]
          ultima_execucao?: string | null
          updated_at?: string
          user_id: string
          valor_maximo?: number | null
          valor_minimo?: number | null
        }
        Update: {
          analise_automatica?: boolean
          ativo?: boolean
          created_at?: string
          excluir?: string[]
          id?: string
          modalidades?: string[]
          nicho_id?: string | null
          nome?: string
          proximo_passo?: number
          so_materiais?: boolean
          termos?: string[]
          ufs?: string[]
          ultima_execucao?: string | null
          updated_at?: string
          user_id?: string
          valor_maximo?: number | null
          valor_minimo?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "radar_buscas_nicho_id_fkey"
            columns: ["nicho_id"]
            isOneToOne: false
            referencedRelation: "nichos"
            referencedColumns: ["id"]
          },
        ]
      }
      radar_resultados: {
        Row: {
          analise_automatica: boolean
          ano: number
          busca_id: string | null
          created_at: string
          data_fim_propostas: string | null
          data_publicacao: string | null
          descartado_em: string | null
          id: string
          link_sistema: string | null
          modalidade_id: string
          municipio: string | null
          numero_controle_pncp: string
          objeto: string | null
          oculto: boolean
          opportunity_id: string | null
          orgao_cnpj: string
          orgao_nome: string | null
          sequencial: number
          status: string
          tentativas: number
          termo_encontrado: string | null
          titulo: string | null
          uf: string | null
          ultimo_erro: string | null
          unidade_nome: string | null
          updated_at: string
          user_id: string
          valor_estimado: number | null
        }
        ComputedFields: never
        Insert: {
          analise_automatica?: boolean
          ano: number
          busca_id?: string | null
          created_at?: string
          data_fim_propostas?: string | null
          data_publicacao?: string | null
          descartado_em?: string | null
          id?: string
          link_sistema?: string | null
          modalidade_id?: string
          municipio?: string | null
          numero_controle_pncp: string
          objeto?: string | null
          oculto?: boolean
          opportunity_id?: string | null
          orgao_cnpj: string
          orgao_nome?: string | null
          sequencial: number
          status?: string
          tentativas?: number
          termo_encontrado?: string | null
          titulo?: string | null
          uf?: string | null
          ultimo_erro?: string | null
          unidade_nome?: string | null
          updated_at?: string
          user_id: string
          valor_estimado?: number | null
        }
        Update: {
          analise_automatica?: boolean
          ano?: number
          busca_id?: string | null
          created_at?: string
          data_fim_propostas?: string | null
          data_publicacao?: string | null
          descartado_em?: string | null
          id?: string
          link_sistema?: string | null
          modalidade_id?: string
          municipio?: string | null
          numero_controle_pncp?: string
          objeto?: string | null
          oculto?: boolean
          opportunity_id?: string | null
          orgao_cnpj?: string
          orgao_nome?: string | null
          sequencial?: number
          status?: string
          tentativas?: number
          termo_encontrado?: string | null
          titulo?: string | null
          uf?: string | null
          ultimo_erro?: string | null
          unidade_nome?: string | null
          updated_at?: string
          user_id?: string
          valor_estimado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "radar_resultados_busca_id_fkey"
            columns: ["busca_id"]
            isOneToOne: false
            referencedRelation: "radar_buscas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "radar_resultados_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          created_at: string
          default_risk_percent: number
          default_tax_percent: number
          good_margin: number
          min_margin: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_risk_percent?: number
          default_tax_percent?: number
          good_margin?: number
          min_margin?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          default_risk_percent?: number
          default_tax_percent?: number
          good_margin?: number
          min_margin?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subnichos: {
        Row: {
          created_at: string
          id: string
          nicho_id: string
          nome: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nicho_id: string
          nome: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          nicho_id?: string
          nome?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subnichos_nicho_id_fkey"
            columns: ["nicho_id"]
            isOneToOne: false
            referencedRelation: "nichos"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          avg_delivery_days: number | null
          categories: string[]
          cidade: string | null
          cnpj: string | null
          condicoes_pagamento: string | null
          contact_name: string | null
          created_at: string
          delivers_to_agency: boolean
          email: string | null
          frete_bh: string | null
          garantia: string | null
          google_place_id: string | null
          had_problems: boolean
          id: string
          issues_invoice: boolean
          legal_name: string
          notes: string | null
          origem: string
          quantidade_minima: number | null
          rating_aftersales: number
          rating_deadline: number
          rating_price: number
          rating_quality: number
          rating_response: number
          real_stock: boolean
          return_policy: string | null
          telefone: string | null
          trust_level: string
          uf: string | null
          ultima_cotacao: string | null
          updated_at: string
          user_id: string
          vende_sob_demanda: string
          vendedor: string | null
          website: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          avg_delivery_days?: number | null
          categories?: string[]
          cidade?: string | null
          cnpj?: string | null
          condicoes_pagamento?: string | null
          contact_name?: string | null
          created_at?: string
          delivers_to_agency?: boolean
          email?: string | null
          frete_bh?: string | null
          garantia?: string | null
          google_place_id?: string | null
          had_problems?: boolean
          id?: string
          issues_invoice?: boolean
          legal_name: string
          notes?: string | null
          origem?: string
          quantidade_minima?: number | null
          rating_aftersales?: number
          rating_deadline?: number
          rating_price?: number
          rating_quality?: number
          rating_response?: number
          real_stock?: boolean
          return_policy?: string | null
          telefone?: string | null
          trust_level?: string
          uf?: string | null
          ultima_cotacao?: string | null
          updated_at?: string
          user_id: string
          vende_sob_demanda?: string
          vendedor?: string | null
          website?: string | null
          whatsapp?: string | null
        }
        Update: {
          avg_delivery_days?: number | null
          categories?: string[]
          cidade?: string | null
          cnpj?: string | null
          condicoes_pagamento?: string | null
          contact_name?: string | null
          created_at?: string
          delivers_to_agency?: boolean
          email?: string | null
          frete_bh?: string | null
          garantia?: string | null
          google_place_id?: string | null
          had_problems?: boolean
          id?: string
          issues_invoice?: boolean
          legal_name?: string
          notes?: string | null
          origem?: string
          quantidade_minima?: number | null
          rating_aftersales?: number
          rating_deadline?: number
          rating_price?: number
          rating_quality?: number
          rating_response?: number
          real_stock?: boolean
          return_policy?: string | null
          telefone?: string | null
          trust_level?: string
          uf?: string | null
          ultima_cotacao?: string | null
          updated_at?: string
          user_id?: string
          vende_sob_demanda?: string
          vendedor?: string | null
          website?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      whatsapp_mensagens: {
        Row: {
          arquivo_nome: string | null
          arquivo_tipo: string | null
          cotacao_id: string | null
          created_at: string
          de: string
          id: string
          leitura: NonNullable<Json>
          supplier_id: string | null
          texto: string | null
          tipo: string
          user_id: string
          wa_message_id: string
        }
        ComputedFields: never
        Insert: {
          arquivo_nome?: string | null
          arquivo_tipo?: string | null
          cotacao_id?: string | null
          created_at?: string
          de: string
          id?: string
          leitura?: NonNullable<Json>
          supplier_id?: string | null
          texto?: string | null
          tipo: string
          user_id: string
          wa_message_id: string
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_tipo?: string | null
          cotacao_id?: string | null
          created_at?: string
          de?: string
          id?: string
          leitura?: NonNullable<Json>
          supplier_id?: string | null
          texto?: string | null
          tipo?: string
          user_id?: string
          wa_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_mensagens_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_mensagens_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
