'use client';

import React, { useState, useMemo } from 'react';
import { ClientQuoteRequest, QuoteRequestStatus } from '@/types/ppf';
import { calculatePPFJob } from '@/utils/ppfCalculations';
import {
  Inbox,
  Search,
  Scissors,
  Box,
  Phone,
  Mail,
  Trash2,
  CheckCircle2,
  Clock,
  Archive,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';

interface QuoteRequestsViewProps {
  requests: ClientQuoteRequest[];
  onOpenInCuttingTable: (request: ClientQuoteRequest) => void;
  onConvertToJob: (request: ClientQuoteRequest, estimatedLinearMeters: number) => void;
  onUpdateStatus: (id: string, status: QuoteRequestStatus) => Promise<void>;
  onDeleteRequest: (id: string) => Promise<void>;
}

const STATUS_META: Record<
  QuoteRequestStatus,
  { label: string; color: string; bg: string }
> = {
  PENDING: {
    label: 'Nueva',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.12)',
  },
  IN_CUTTING: {
    label: 'En Corte',
    color: '#60a5fa',
    bg: 'rgba(96, 165, 250, 0.14)',
  },
  COMPLETED: {
    label: 'Completada',
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.14)',
  },
  ARCHIVED: {
    label: 'Archivada',
    color: '#9ca3af',
    bg: 'rgba(156, 163, 175, 0.12)',
  },
};

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildWhatsAppHref(req: ClientQuoteRequest): string {
  const digits = req.clientPhone.replace(/[^\d]/g, '');
  const text = encodeURIComponent(
    `Hola ${req.clientName}! Recibimos tu configuración PPF (${req.code}) para tu ${req.vehicleName} con ${req.panelNames.length} paneles.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

export const QuoteRequestsView: React.FC<QuoteRequestsViewProps> = ({
  requests,
  onOpenInCuttingTable,
  onConvertToJob,
  onUpdateStatus,
  onDeleteRequest,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | QuoteRequestStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'PENDING').length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return requests.filter((req) => {
      const matchesStatus = statusFilter === 'ALL' || req.status === statusFilter;
      const matchesQuery =
        !q ||
        req.code.toLowerCase().includes(q) ||
        req.clientName.toLowerCase().includes(q) ||
        req.clientPhone.toLowerCase().includes(q) ||
        req.vehicleName.toLowerCase().includes(q) ||
        (req.licensePlate || '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [requests, statusFilter, searchQuery]);

  const handleCopyConfiguratorUrl = async () => {
    const url = `${window.location.origin}/configurador`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.open('/configurador', '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
      {/* Header */}
      <div className="section-header">
        <div>
          <div
            className="mono"
            style={{
              fontSize: 'var(--text-xs)',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--text-muted)',
              marginBottom: '4px',
            }}
          >
            PORTAL CLIENTE 3D · {pendingCount} {pendingCount === 1 ? 'PENDIENTE' : 'PENDIENTES'}
          </div>
          <h1 style={{ fontSize: 'var(--text-xl)', margin: 0 }}>
            Solicitudes de Clientes
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleCopyConfiguratorUrl}
            className="btn btn-secondary"
            title="Copiar enlace público del configurador 3D para enviar a clientes"
          >
            {copiedLink ? <Check size={14} color="#4ade80" /> : <Copy size={14} />}
            <span>{copiedLink ? 'Link copiado' : 'Copiar link /configurador'}</span>
          </button>

          <a
            href="/configurador"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            <ExternalLink size={14} />
            <span>Abrir Portal Cliente 3D</span>
          </a>
        </div>
      </div>

      {/* Filters Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-card)',
          borderRadius: 'var(--radius-lg)',
          padding: '12px 16px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {(
            [
              { id: 'ALL', label: `Todas (${requests.length})` },
              { id: 'PENDING', label: `Nuevas (${pendingCount})` },
              {
                id: 'IN_CUTTING',
                label: `En Corte (${requests.filter((r) => r.status === 'IN_CUTTING').length})`,
              },
              {
                id: 'COMPLETED',
                label: `Completadas (${requests.filter((r) => r.status === 'COMPLETED').length})`,
              },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div style={{ position: 'relative', minWidth: '240px', flex: '0 1 320px' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '11px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            placeholder="Buscar cliente, vehículo, código..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input-field"
            style={{ paddingLeft: '32px', width: '100%' }}
          />
        </div>
      </div>

      {/* Request Cards */}
      {filteredRequests.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-card)',
            borderRadius: 'var(--radius-lg)',
            padding: '48px 24px',
            textAlign: 'center',
            color: 'var(--text-muted)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <Inbox size={28} />
          <div style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            No hay solicitudes que coincidan con el filtro
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', maxWidth: '420px' }}>
            Compartí el enlace <code>/configurador</code> con tus clientes para que armen su selección 3D y te llegue directo a esta bandeja.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredRequests.map((req) => {
            const meta = STATUS_META[req.status] || STATUS_META.PENDING;
            // Internal workshop calculation (NEVER shown to the client in /configurador)
            const internalEstimate = calculatePPFJob({
              panelIds: req.panelIds,
              materialGrade: req.materialGrade,
              vehicleModelId: req.vehicleId,
              wasteMarginPercent: 10,
            });

            return (
              <div
                key={req.id}
                style={{
                  background: 'var(--bg-card)',
                  border:
                    req.status === 'PENDING'
                      ? '1px solid rgba(251, 191, 36, 0.35)'
                      : '1px solid var(--border-card)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '18px 20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                {/* Top Row: Identity + Status + Internal Workshop Estimate */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                        }}
                      >
                        {req.code}
                      </span>
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          color: meta.color,
                          background: meta.bg,
                        }}
                      >
                        {meta.label}
                      </span>
                      <span
                        className="mono"
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Clock size={11} />
                        {formatRelativeDate(req.createdAt)}
                      </span>
                    </div>

                    <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {req.vehicleName}{' '}
                      {req.licensePlate && (
                        <span
                          className="mono"
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 500,
                            color: 'var(--text-secondary)',
                            marginLeft: '6px',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {req.licensePlate}
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '14px',
                        fontSize: '0.8rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <strong>{req.clientName}</strong>
                      <a
                        href={buildWhatsAppHref(req)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          color: '#4ade80',
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Phone size={12} />
                        <span>{req.clientPhone}</span>
                      </a>
                      {req.clientEmail && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}>
                          <Mail size={12} />
                          <span>{req.clientEmail}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Internal Telemetry (Only visible in Backoffice) */}
                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      gap: '14px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                      padding: '8px 12px',
                      fontSize: '0.72rem',
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>PANELES</div>
                      <strong style={{ color: 'var(--text-primary)' }}>{req.panelIds.length}</strong>
                    </div>
                    <div style={{ width: '1px', background: 'var(--border-card)' }} />
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>ROLLO EST.</div>
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {internalEstimate.billedLinearMeters.toFixed(2)}m
                      </strong>
                    </div>
                    <div style={{ width: '1px', background: 'var(--border-card)' }} />
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.64rem' }}>SUP. NETA</div>
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {internalEstimate.sqMetersTotal.toFixed(2)}m²
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Selected Panels Chips */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {req.panelNames.map((name, idx) => (
                    <span
                      key={`${req.id}-panel-${idx}`}
                      style={{
                        fontSize: '0.73rem',
                        padding: '3px 9px',
                        borderRadius: '999px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {name}
                    </span>
                  ))}
                </div>

                {req.notes && (
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderLeft: '2px solid var(--accent-red)',
                      padding: '6px 10px',
                    }}
                  >
                    {req.notes}
                  </div>
                )}

                {/* Action Bar */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    paddingTop: '10px',
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => onOpenInCuttingTable(req)}
                      className="btn btn-primary btn-sm"
                    >
                      <Box size={13} />
                      <span>Abrir en Mesa de Corte</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onConvertToJob(req, internalEstimate.billedLinearMeters)
                      }
                      className="btn btn-secondary btn-sm"
                    >
                      <Scissors size={13} />
                      <span>Crear Orden de Corte</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {req.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(req.id, 'COMPLETED')}
                        className="btn btn-secondary btn-sm"
                        title="Marcar como completada"
                      >
                        <CheckCircle2 size={13} />
                        <span>Completar</span>
                      </button>
                    )}

                    {req.status !== 'ARCHIVED' && (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(req.id, 'ARCHIVED')}
                        className="btn btn-secondary btn-sm"
                        title="Archivar solicitud"
                      >
                        <Archive size={13} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar la solicitud ${req.code} de ${req.clientName}?`)) {
                          onDeleteRequest(req.id);
                        }
                      }}
                      className="btn btn-secondary btn-sm"
                      title="Eliminar solicitud"
                      style={{ color: '#f87171' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

