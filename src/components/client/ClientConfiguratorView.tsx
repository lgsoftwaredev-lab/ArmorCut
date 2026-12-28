'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  VEHICLE_CATALOG,
  STANDARD_PANELS,
  PACKAGE_PRESETS,
} from '@/data/materialsAndPanels';
import { ClientQuoteRequest } from '@/types/ppf';
import { QuoteService } from '@/lib/quoteService';
import { VehicleCatalogSelector, BRAND_LOGOS } from '@/components/matrix/VehicleCatalogSelector';
import { Vehicle3DShowroom } from '@/components/matrix/Vehicle3DShowroom';
import { PlusCarsLogo } from '@/components/brand/PlusCarsBrand';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';

type ClientStep = 'CATALOG' | 'CONFIGURE' | 'SUCCESS';

export const ClientConfiguratorView: React.FC = () => {
  const [step, setStep] = useState<ClientStep>('CATALOG');
  const [catalogBrand, setCatalogBrand] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('golf_gti_mk7_5p');
  const vehicle = VEHICLE_CATALOG[selectedVehicleId] || VEHICLE_CATALOG.golf_gti_mk7;

  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([
    'hood',
    'bumper_front',
    'fender_left',
    'fender_right',
    'mirrors',
    'headlights',
  ]);
  const [hoveredPanelId, setHoveredPanelId] = useState<string | null>(null);
  const [activeZone, setActiveZone] = useState<string>('ALL');

  // Quote submission modal state
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<ClientQuoteRequest | null>(null);

  const togglePanel = useCallback((panelId: string) => {
    setSelectedPanelIds((prev) =>
      prev.includes(panelId) ? prev.filter((id) => id !== panelId) : [...prev, panelId]
    );
  }, []);

  const selectedPanels = useMemo(
    () => STANDARD_PANELS.filter((p) => selectedPanelIds.includes(p.id)),
    [selectedPanelIds]
  );

  const filteredPanels = useMemo(
    () =>
      STANDARD_PANELS.filter((p) => {
        if (activeZone === 'ALL') return true;
        if (activeZone === 'FRONT') return p.category === 'front';
        if (activeZone === 'SIDES') return p.category === 'sides';
        if (activeZone === 'REAR_ROOF') return p.category === 'rear' || p.category === 'roof';
        if (activeZone === 'DETAILS') return p.isMicroDetail || p.category === 'aero';
        return true;
      }),
    [activeZone]
  );

  const sameBrandModels = useMemo(
    () => Object.values(VEHICLE_CATALOG).filter((v) => v.brand === vehicle.brand),
    [vehicle.brand]
  );

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientPhone.trim()) {
      setSubmitError('Por favor completá tu nombre y WhatsApp / teléfono.');
      return;
    }
    if (selectedPanelIds.length === 0) {
      setSubmitError('Seleccioná al menos un panel en el modelo 3D.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const created = await QuoteService.createRequest({
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        vehicleBrand: vehicle.brand,
        vehicleYear: vehicle.year,
        licensePlate: licensePlate.trim() || undefined,
        panelIds: selectedPanelIds,
        panelNames: selectedPanels.map((p) => p.spanishName || p.name),
        materialGrade: 'PREMIUM',
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        clientEmail: clientEmail.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      setSubmittedRequest(created);
      setIsSubmitModalOpen(false);
      setStep('SUCCESS');
    } catch (err) {
      console.error('Error submitting client quote request:', err);
      setSubmitError('No se pudo enviar la solicitud. Intentá nuevamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetFlow = () => {
    setSubmittedRequest(null);
    setClientName('');
    setClientPhone('');
    setClientEmail('');
    setLicensePlate('');
    setNotes('');
    setCatalogBrand(null);
    setStep('CATALOG');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-main)' }}>
      {/* Clean Client-Facing Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(9, 10, 13, 0.9)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div
          style={{
            maxWidth: '1400px',
            margin: '0 auto',
            padding: '14px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <PlusCarsLogo height={18} />
            <div style={{ width: '1px', height: '16px', background: 'var(--border-card)' }} />
            <span
              className="mono"
              style={{
                fontSize: '0.72rem',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--text-secondary)',
              }}
            >
              Configurador PPF 3D
            </span>
          </div>

          {/* Stepper Indicator */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.75rem',
            }}
          >
            {[
              { id: 'CATALOG', num: '1', label: 'Vehículo' },
              { id: 'CONFIGURE', num: '2', label: 'Paneles 3D' },
              { id: 'SUCCESS', num: '3', label: 'Enviado' },
            ].map((item, idx) => {
              const isActive = step === item.id;
              const isDone =
                (step === 'CONFIGURE' && idx === 0) ||
                (step === 'SUCCESS' && idx < 2);
              return (
                <React.Fragment key={item.id}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: isActive
                        ? 'var(--text-primary)'
                        : isDone
                        ? 'var(--color-success)'
                        : 'var(--text-muted)',
                      fontWeight: isActive ? 600 : 400,
                    }}
                  >
                    <span
                      className="mono"
                      style={{
                        width: '20px',
                        height: '20px',
                        borderRadius: '50%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.68rem',
                        background: isActive
                          ? 'var(--accent-red)'
                          : isDone
                          ? 'rgba(34, 197, 94, 0.16)'
                          : 'var(--bg-surface)',
                        color: isActive
                          ? '#ffffff'
                          : isDone
                          ? 'var(--color-success)'
                          : 'var(--text-muted)',
                        border: isActive
                          ? '1px solid var(--accent-red)'
                          : '1px solid var(--border-card)',
                      }}
                    >
                      {isDone ? <Check size={11} /> : item.num}
                    </span>
                    <span>{item.label}</span>
                  </div>
                  {idx < 2 && (
                    <div style={{ width: '18px', height: '1px', background: 'var(--border-card)' }} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        style={{
          flex: 1,
          width: '100%',
          maxWidth: '1400px',
          margin: '0 auto',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
        }}
      >
        {/* STEP 1: VEHICLE CATALOG */}
        {step === 'CATALOG' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(230, 25, 55, 0.08) 0%, rgba(18, 20, 26, 0.9) 60%)',
                border: '1px solid var(--border-card)',
                borderRadius: 'var(--radius-lg)',
                padding: '24px 28px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.09em',
                    color: 'var(--accent-red)',
                    marginBottom: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Shield size={13} />
                  <span>Protección Paint Protection Film</span>
                </div>
                <h1 style={{ fontSize: '1.55rem', fontWeight: 700, margin: '0 0 6px 0' }}>
                  Elegí tu vehículo y diseñá tu cobertura en 3D
                </h1>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: '640px' }}>
                  Seleccioná tu marca y modelo, tocá directamente sobre el auto qué piezas querés proteger y enviá tu configuración a nuestro taller.
                </p>
              </div>
            </div>

            <VehicleCatalogSelector
              vehicles={Object.values(VEHICLE_CATALOG)}
              initialBrand={catalogBrand}
              onSelectVehicle={(vehicleId) => {
                const chosen = VEHICLE_CATALOG[vehicleId];
                if (chosen) setCatalogBrand(chosen.brand);
                setSelectedVehicleId(vehicleId);
                setStep('CONFIGURE');
              }}
            />
          </div>
        )}

        {/* STEP 2: 3D CONFIGURATOR (ZERO PRICES, ZERO METERS) */}
        {step === 'CONFIGURE' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Compact Vehicle Top Bar */}
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-card)',
                borderRadius: 'var(--radius-lg)',
                padding: '12px 18px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setStep('CATALOG')}
                  className="btn btn-secondary btn-sm"
                >
                  <ArrowLeft size={14} />
                  <span>Cambiar vehículo</span>
                </button>

                {BRAND_LOGOS[vehicle.brand] && (
                  <img
                    src={BRAND_LOGOS[vehicle.brand]}
                    alt={vehicle.brand}
                    style={{ height: '24px', width: 'auto', objectFit: 'contain' }}
                  />
                )}

                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--text-primary)' }}>
                    {vehicle.name}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Tocá directamente sobre el auto en 3D para activar o quitar paneles
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                {sameBrandModels.length > 1 && (
                  <select
                    value={selectedVehicleId}
                    onChange={(e) => setSelectedVehicleId(e.target.value)}
                    aria-label="Seleccionar versión de la marca"
                    style={{
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-card)',
                      borderRadius: 'var(--radius-md)',
                      padding: '6px 10px',
                      fontSize: '0.78rem',
                      outline: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    {sameBrandModels.map((m) => (
                      <option key={m.id} value={m.id} style={{ background: '#12141a' }}>
                        {m.name} ({m.year})
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedPanelIds([])}
                  className="btn btn-secondary btn-sm"
                  disabled={selectedPanelIds.length === 0}
                >
                  <RotateCcw size={13} />
                  <span>Limpiar</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setIsSubmitModalOpen(true);
                  }}
                  className="btn btn-primary btn-sm"
                  disabled={selectedPanelIds.length === 0}
                >
                  <Send size={13} />
                  <span>Enviar al taller ({selectedPanelIds.length})</span>
                </button>
              </div>
            </div>

            {/* Main 2-Column Interactive Layout */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.75fr) minmax(300px, 1fr)',
                gap: '16px',
                alignItems: 'start',
              }}
              className="client-configurator-grid"
            >
              {/* Left: 3D Showroom + Quick Kits */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    borderRadius: 'var(--radius-lg)',
                    overflow: 'hidden',
                    border: '1px solid var(--border-card)',
                    background: 'var(--bg-card)',
                  }}
                >
                  <Vehicle3DShowroom
                    selectedPanelIds={selectedPanelIds}
                    onTogglePanel={togglePanel}
                    hoveredPanelId={hoveredPanelId}
                    onHoverPanel={setHoveredPanelId}
                    vehicleModelPath={vehicle.model3dPath}
                    vehicleName={vehicle.name}
                  />
                </div>

                {/* Quick Kits (No prices, no meters) */}
                <div
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-card)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Sparkles size={14} color="var(--accent-red)" />
                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      Paquetes recomendados
                    </span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      — Elegí una base y después personalizá pieza por pieza
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    {PACKAGE_PRESETS.map((preset) => {
                      const isSelected =
                        preset.recommendedPanelIds.length === selectedPanelIds.length &&
                        preset.recommendedPanelIds.every((id) => selectedPanelIds.includes(id));

                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSelectedPanelIds(preset.recommendedPanelIds)}
                          style={{
                            textAlign: 'left',
                            padding: '12px',
                            borderRadius: 'var(--radius-md)',
                            background: isSelected ? 'rgba(230, 25, 55, 0.12)' : 'var(--bg-surface)',
                            border: isSelected
                              ? '1px solid var(--accent-red)'
                              : '1px solid var(--border-card)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {preset.name}
                            </span>
                            <span
                              className="mono"
                              style={{
                                fontSize: '0.65rem',
                                padding: '2px 6px',
                                borderRadius: '999px',
                                background: 'rgba(255,255,255,0.06)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {preset.recommendedPanelIds.length} pzs
                            </span>
                          </div>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                            {preset.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Simple Panel Selector & CTA */}
              <div
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-card)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>
                      Paneles a proteger
                    </h2>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {selectedPanelIds.length === 0
                        ? 'Ninguna pieza seleccionada'
                        : `${selectedPanelIds.length} ${selectedPanelIds.length === 1 ? 'pieza seleccionada' : 'piezas seleccionadas'}`}
                    </span>
                  </div>
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.72rem',
                      padding: '3px 8px',
                      borderRadius: '999px',
                      background: selectedPanelIds.length > 0 ? 'rgba(230, 25, 55, 0.14)' : 'var(--bg-surface)',
                      color: selectedPanelIds.length > 0 ? '#ff6b81' : 'var(--text-muted)',
                      border: '1px solid var(--border-card)',
                    }}
                  >
                    {selectedPanelIds.length} / {STANDARD_PANELS.length}
                  </span>
                </div>

                {/* Zone Filter Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {[
                    { id: 'ALL', label: 'Todos' },
                    { id: 'FRONT', label: 'Frente' },
                    { id: 'SIDES', label: 'Laterales' },
                    { id: 'REAR_ROOF', label: 'Techo y Cola' },
                    { id: 'DETAILS', label: 'Detalles' },
                  ].map((z) => {
                    const active = activeZone === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => setActiveZone(z.id)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '0.72rem',
                          fontWeight: active ? 600 : 500,
                          background: active ? 'var(--text-primary)' : 'var(--bg-surface)',
                          color: active ? '#090a0d' : 'var(--text-secondary)',
                          border: '1px solid var(--border-card)',
                          cursor: 'pointer',
                        }}
                      >
                        {z.label}
                      </button>
                    );
                  })}
                </div>

                {/* Panel Checklist (NO prices, NO meters) */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    maxHeight: '420px',
                    overflowY: 'auto',
                    paddingRight: '4px',
                  }}
                >
                  {filteredPanels.map((panel) => {
                    const isSelected = selectedPanelIds.includes(panel.id);
                    const isHovered = hoveredPanelId === panel.id;

                    return (
                      <button
                        key={panel.id}
                        type="button"
                        onClick={() => togglePanel(panel.id)}
                        onMouseEnter={() => setHoveredPanelId(panel.id)}
                        onMouseLeave={() => setHoveredPanelId(null)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '9px 11px',
                          borderRadius: 'var(--radius-md)',
                          background: isSelected
                            ? 'rgba(230, 25, 55, 0.12)'
                            : isHovered
                            ? 'rgba(255, 255, 255, 0.05)'
                            : 'var(--bg-surface)',
                          border: isSelected
                            ? '1px solid rgba(230, 25, 55, 0.55)'
                            : '1px solid var(--border-subtle)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.12s ease',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: isSelected ? 600 : 400,
                            color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {panel.spanishName || panel.name}
                        </span>

                        <span
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            background: isSelected ? 'var(--accent-red)' : 'transparent',
                            border: isSelected
                              ? '1px solid var(--accent-red)'
                              : '1px solid var(--border-card)',
                            color: '#ffffff',
                          }}
                        >
                          {isSelected && <Check size={12} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Primary Submit CTA */}
                <div
                  style={{
                    borderTop: '1px solid var(--border-subtle)',
                    paddingTop: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError(null);
                      setIsSubmitModalOpen(true);
                    }}
                    disabled={selectedPanelIds.length === 0}
                    className="btn btn-primary"
                    style={{ width: '100%', justifyContent: 'center', padding: '11px 16px' }}
                  >
                    <Send size={15} />
                    <span>
                      Enviar selección al taller ({selectedPanelIds.length}{' '}
                      {selectedPanelIds.length === 1 ? 'panel' : 'paneles'})
                    </span>
                  </button>
                  <p
                    style={{
                      margin: 0,
                      textAlign: 'center',
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Nuestro equipo revisará tu configuración y te responderá por WhatsApp con el presupuesto y disponibilidad.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: CONFIRMATION SCREEN */}
        {step === 'SUCCESS' && submittedRequest && (
          <div
            style={{
              maxWidth: '620px',
              margin: '32px auto',
              width: '100%',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-card)',
              borderRadius: 'var(--radius-lg)',
              padding: '32px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '16px',
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: 'rgba(34, 197, 94, 0.14)',
                border: '1px solid rgba(34, 197, 94, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-success)',
              }}
            >
              <CheckCircle2 size={28} />
            </div>

            <div>
              <div
                className="mono"
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--color-success)',
                  letterSpacing: '0.08em',
                  marginBottom: '6px',
                }}
              >
                SOLICITUD #{submittedRequest.code}
              </div>
              <h2 style={{ margin: '0 0 8px 0', fontSize: '1.35rem' }}>
                ¡Recibimos tu configuración!
              </h2>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                Gracias, <strong>{submittedRequest.clientName}</strong>. Ya enviamos la selección de tu{' '}
                <strong>{submittedRequest.vehicleName}</strong> al equipo técnico del taller. Te contactaremos pronto al{' '}
                <strong>{submittedRequest.clientPhone}</strong>.
              </p>
            </div>

            <div
              style={{
                width: '100%',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 16px',
                textAlign: 'left',
              }}
            >
              <div
                className="mono"
                style={{
                  fontSize: '0.68rem',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  marginBottom: '8px',
                }}
              >
                Paneles seleccionados ({submittedRequest.panelNames.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {submittedRequest.panelNames.map((name) => (
                  <span
                    key={name}
                    style={{
                      fontSize: '0.74rem',
                      padding: '4px 9px',
                      borderRadius: '999px',
                      background: 'rgba(230, 25, 55, 0.12)',
                      border: '1px solid rgba(230, 25, 55, 0.35)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetFlow}
              className="btn btn-secondary"
              style={{ marginTop: '6px' }}
            >
              Configurar otro vehículo
            </button>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer
        style={{
          borderTop: '1px solid var(--border-subtle)',
          padding: '18px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          maxWidth: '1400px',
          width: '100%',
          margin: '0 auto',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
        }}
      >
        <span>Protección PPF · Configurador Interactivo 3D</span>
        <PlusCarsLogo height={12} />
      </footer>

      {/* Submit Quote Modal */}
      {isSubmitModalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setIsSubmitModalOpen(false);
            }
          }}
        >
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '18px 22px',
                borderBottom: '1px solid var(--border-card)',
              }}
            >
              <div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.68rem',
                    color: 'var(--accent-red)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  }}
                >
                  {vehicle.name} · {selectedPanels.length} PANELES
                </div>
                <h3 style={{ margin: '2px 0 0 0', fontSize: '1.05rem', fontWeight: 700 }}>
                  Enviar configuración al taller
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setIsSubmitModalOpen(false)}
                className="btn btn-secondary btn-sm"
              >
                <X size={15} />
              </button>
            </div>

            <form
              onSubmit={handleSubmitRequest}
              style={{
                padding: '20px 22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              {/* Selected panels summary */}
              <div
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '10px 12px',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  Piezas elegidas:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {selectedPanels.map((p) => (
                    <span
                      key={p.id}
                      style={{
                        fontSize: '0.72rem',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: 'rgba(255,255,255,0.06)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {p.spanishName || p.name}
                    </span>
                  ))}
                </div>
              </div>

              {submitError && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--color-danger-bg)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    color: '#fca5a5',
                    fontSize: '0.78rem',
                  }}
                >
                  {submitError}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.78rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Nombre y Apellido *</span>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Martín Gómez"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="input-field"
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.78rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>WhatsApp / Teléfono *</span>
                  <input
                    type="tel"
                    required
                    placeholder="Ej: +54 9 11 5555-1234"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="input-field"
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.78rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Email (opcional)</span>
                  <input
                    type="email"
                    placeholder="tu@email.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="input-field"
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.78rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Patente (opcional)</span>
                  <input
                    type="text"
                    placeholder="Ej: AG 123 CD"
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
                    className="input-field"
                  />
                </label>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.78rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Comentarios o preferencia de acabado (opcional)</span>
                <textarea
                  rows={2}
                  placeholder="Ej: Busco acabado brillante o satinado, tengo disponibilidad la próxima semana..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-field"
                  style={{ resize: 'vertical' }}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setIsSubmitModalOpen(false)}
                  className="btn btn-secondary"
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting}
                >
                  <Send size={14} />
                  <span>{isSubmitting ? 'Enviando...' : 'Enviar solicitud'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        @media (max-width: 960px) {
          .client-configurator-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};

