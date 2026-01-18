-- ============================================
-- Migration: Criar tabela usuarios
-- ============================================

-- Remove a tabela se já existir (cuidado em produção!)
DROP TABLE IF EXISTS usuarios CASCADE;

-- Cria a tabela usuarios com campos básicos
CREATE TABLE usuarios (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Cria índice no email para buscas rápidas
CREATE INDEX idx_usuarios_email ON usuarios(email);

-- Cria índice no campo active para filtros
CREATE INDEX idx_usuarios_active ON usuarios(active);

-- Função para atualizar automaticamente o campo updated_at
CREATE OR REPLACE FUNCTION update_usuarios_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger para chamar a função antes de cada UPDATE
CREATE TRIGGER trigger_usuarios_updated_at
BEFORE UPDATE ON usuarios
FOR EACH ROW
EXECUTE FUNCTION update_usuarios_updated_at();

-- Adiciona comentários para documentação
COMMENT ON TABLE usuarios IS 'Tabela de usuários do sistema';
COMMENT ON COLUMN usuarios.id IS 'ID único do usuário (auto-incremento)';
COMMENT ON COLUMN usuarios.name IS 'Nome completo do usuário';
COMMENT ON COLUMN usuarios.email IS 'Email único do usuário (usado para login)';
COMMENT ON COLUMN usuarios.active IS 'Indica se o usuário está ativo no sistema';
COMMENT ON COLUMN usuarios.created_at IS 'Data/hora de criação do registro';
COMMENT ON COLUMN usuarios.updated_at IS 'Data/hora da última atualização (atualizado automaticamente)';
