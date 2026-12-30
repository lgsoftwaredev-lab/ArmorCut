'use client';

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  VEHICLE_CATALOG,
  STANDARD_PANELS,
  PACKAGE_PRESETS,
} from '@/data/materialsAndPanels';
import { ClientQuoteRequest, VehicleProfile } from '@/types/ppf';
import { QuoteService } from '@/lib/quoteService';
import { BRAND_LOGOS } from '@/components/matrix/VehicleCatalogSelector';
import { Vehicle3DShowroom } from '@/components/matrix/Vehicle3DShowroom';
import { PlusCarsLogo } from '@/components/brand/PlusCarsBrand';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Moon,
  RotateCcw,
  Search,
  Send,
  Sun,
  X,
} from 'lucide-react';

type ClientStep = 'CATALOG' | 'CONFIGURE' | 'SUCCESS';
type ClientTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'armorcut_client_theme_v1';

const CATEGORY_LABEL: Record<string, string> = {
  HATCHBACK: 'Hatchback',
  SUV: 'SUV',
  COUPE_SUPERCAR: 'Coupé',
  SEDAN: 'Sedán',
  PICKUP: 'Pick-up',
};

export const ClientConfiguratorView: React.FC = () => {
  const [theme, setTheme] = useState<ClientTheme>('light');
  const [step, setStep] = useState<ClientStep>('CATALOG');
  const [activeBrandFilter, setActiveBrandFilter] = useState<string>('ALL');
  const [catalogSearch, setCatalogSearch] = useState('');

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('golf_gti_mk7');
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

  // Restore saved client theme preference
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Sync iOS Dynamic Island / Safari status bar & root background with active Blanco/Negro theme
  useEffect(() => {
    const color = theme === 'light' ? '#fafafa' : '#09090b';
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;

    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"][data-dynamic="client"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.setAttribute('data-dynamic', 'client');
      document.head.appendChild(meta);
    }
    meta.content = color;

    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
      meta?.remove();
    };
  }, [theme]);

  const handleToggleTheme = (next: ClientTheme) => {
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const isLight = theme === 'light';

  // Pure monochrome editorial palette
  const p = useMemo(
    () =>
      isLight
        ? {
            bg: '#fafafa',
            surface: '#ffffff',
            surfaceAlt: '#f4f4f5',
            border: '#e4e4e7',
            borderStrong: '#d4d4d8',
            text: '#09090b',
            textSec: '#52525b',
            textMuted: '#71717a',
            solidBg: '#09090b',
            solidFg: '#ffffff',
            hoverBg: '#f4f4f5',
            headerBg: 'rgba(250, 250, 250, 0.88)',
            modalBackdrop: 'rgba(9, 9, 11, 0.45)',
          }
        : {
            bg: '#09090b',
            surface: '#111114',
            surfaceAlt: '#18181b',
            border: '#27272a',
            borderStrong: '#3f3f46',
            text: '#fafafa',
            textSec: '#a1a1aa',
            textMuted: '#71717a',
            solidBg: '#fafafa',
            solidFg: '#09090b',
            hoverBg: '#1c1c21',
            headerBg: 'rgba(9, 9, 11, 0.88)',
            modalBackdrop: 'rgba(0, 0, 0, 0.72)',
          },
    [isLight]
  );

  const allVehicles = useMemo(() => Object.values(VEHICLE_CATALOG), []);

  const brands = useMemo(() => {
    const unique = Array.from(new Set(allVehicles.map((v) => v.brand))).sort();
    return unique;
  }, [allVehicles]);

  const filteredVehicles = useMemo(() => {
    const q = catalogSearch.toLowerCase().trim();
    return allVehicles.filter((v) => {
      const matchBrand = activeBrandFilter === 'ALL' || v.brand === activeBrandFilter;
      const matchSearch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.brand.toLowerCase().includes(q) ||
        String(v.year).includes(q);
      return matchBrand && matchSearch;
    });
  }, [allVehicles, activeBrandFilter, catalogSearch]);

  const togglePanel = useCallback((panelId: string) => {
    setSelectedPanelIds((prev) =>
      prev.includes(panelId) ? prev.filter((id) => id !== panelId) : [...prev, panelId]
    );
  }, []);

  const selectedPanels = useMemo(
    () => STANDARD_PANELS.filter((panel) => selectedPanelIds.includes(panel.id)),
    [selectedPanelIds]
  );

  const filteredPanels = useMemo(
    () =>
      STANDARD_PANELS.filter((panel) => {
        if (activeZone === 'ALL') return true;
        if (activeZone === 'FRONT') return panel.category === 'front';
        if (activeZone === 'SIDES') return panel.category === 'sides';
        if (activeZone === 'REAR_ROOF') return panel.category === 'rear' || panel.category === 'roof';
        if (activeZone === 'DETAILS') return panel.isMicroDetail || panel.category === 'aero';
        return true;
      }),
    [activeZone]
  );

  const sameBrandModels = useMemo(
    () => allVehicles.filter((v) => v.brand === vehicle.brand),
    [allVehicles, vehicle.brand]
  );

  const handleSelectVehicle = (v: VehicleProfile) => {
    setSelectedVehicleId(v.id);
    setStep('CONFIGURE');
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientPhone.trim()) {
      setSubmitError('Completá tu nombre y WhatsApp / teléfono.');
      return;
    }
    if (selectedPanelIds.length === 0) {
      setSubmitError('Seleccioná al menos un panel en el plano 3D.');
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
        panelNames: selectedPanels.map((sp) => sp.spanishName || sp.name),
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
    setStep('CATALOG');
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    background: p.surfaceAlt,
    border: `1px solid ${p.border}`,
    color: p.text,
    fontSize: '0.84rem',
    outline: 'none',
    fontFamily: 'inherit',
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: p.bg,
        color: p.text,
        overflowX: 'clip',
        transition: 'background-color 0.2s ease, color 0.2s ease',
      }}
    >
      {/* Ultra-Minimalist Sticky Header (safe-area aware, single row on mobile) */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: p.headerBg,
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          borderBottom: `1px solid ${p.border}`,
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        <div
          className="minimal-header-inner"
          style={{
            maxWidth: '1380px',
            margin: '0 auto',
            padding: '12px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          {/* Brand Lockup: PlusCars Logo + Studio 3D */}
          <button
            type="button"
            onClick={() => setStep('CATALOG')}
            className="minimal-pressable"
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: p.text,
              minWidth: 0,
            }}
          >
            <PlusCarsLogo
              height={16}
              style={{
                filter: isLight ? 'invert(1) hue-rotate(180deg) contrast(1.15)' : 'none',
                transition: 'filter 0.2s ease',
              }}
            />
            <div className="minimal-desktop-only" style={{ width: '1px', height: '14px', background: p.borderStrong }} />
            <span
              className="mono minimal-desktop-only"
              style={{
                fontSize: '0.68rem',
                color: p.textMuted,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              Studio 3D
            </span>
          </button>

          {/* Center Minimal Step Indicator (Desktop only — saves vertical space on mobile) */}
          <div
            className="mono minimal-stepper-desktop"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              fontSize: '0.7rem',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
            }}
          >
            {[
              { id: 'CATALOG', label: '01 Vehículo' },
              { id: 'CONFIGURE', label: '02 Plano 3D' },
              { id: 'SUCCESS', label: '03 Envío' },
            ].map((s, i) => {
              const active = step === s.id;
              return (
                <React.Fragment key={s.id}>
                  <span
                    style={{
                      color: active ? p.text : p.textMuted,
                      fontWeight: active ? 700 : 400,
                    }}
                  >
                    {s.label}
                  </span>
                  {i < 2 && <span style={{ color: p.borderStrong }}>/</span>}
                </React.Fragment>
              );
            })}
          </div>

          {/* Right: Clean Light / Dark Theme Switcher */}
          <div
            role="group"
            aria-label="Seleccionar tema"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '3px',
              borderRadius: '999px',
              background: p.surfaceAlt,
              border: `1px solid ${p.border}`,
              gap: '2px',
            }}
          >
            <button
              type="button"
              onClick={() => handleToggleTheme('light')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 11px',
                borderRadius: '999px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: isLight ? 600 : 500,
                background: isLight ? p.solidBg : 'transparent',
                color: isLight ? p.solidFg : p.textMuted,
                transition: 'all 0.15s ease',
              }}
            >
              <Sun size={13} />
              <span>Blanco</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleTheme('dark')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 11px',
                borderRadius: '999px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: !isLight ? 600 : 500,
                background: !isLight ? p.solidBg : 'transparent',
                color: !isLight ? p.solidFg : p.textMuted,
                transition: 'all 0.15s ease',
              }}
            >
              <Moon size={13} />
              <span>Negro</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`minimal-main ${step === 'CONFIGURE' ? 'has-mobile-sticky-bar' : ''}`}
        style={{
          flex: 1,
          width: '100%',
          maxWidth: '1380px',
          margin: '0 auto',
          padding: '24px 24px 48px',
          display: 'flex',
          flexDirection: 'column',
          gap: '22px',
        }}
      >
        {/* STEP 1: MINIMALIST VEHICLE CATALOG */}
        {step === 'CATALOG' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
            {/* Editorial Title */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: '20px',
                paddingBottom: '20px',
                borderBottom: `1px solid ${p.border}`,
              }}
            >
              <div style={{ maxWidth: '580px' }}>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.68rem',
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: p.textMuted,
                    marginBottom: '10px',
                  }}
                >
                  Paint Protection Film · Configurador
                </div>
                <h1
                  style={{
                    margin: '0 0 10px 0',
                    fontSize: 'clamp(1.6rem, 3vw, 2.25rem)',
                    fontWeight: 600,
                    letterSpacing: '-0.03em',
                    lineHeight: 1.12,
                    color: p.text,
                  }}
                >
                  Seleccioná tu vehículo.
                </h1>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.92rem',
                    color: p.textSec,
                    lineHeight: 1.5,
                  }}
                >
                  Elegí el modelo para abrir el plano 3D interactivo y marcar exactamente qué piezas querés proteger.
                </p>
              </div>

              {/* Minimal Search */}
              <div style={{ position: 'relative', width: '100%', maxWidth: '280px' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: p.textMuted,
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="search"
                  enterKeyHint="search"
                  placeholder="Buscar marca o modelo..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  style={{
                    ...inputStyle,
                    paddingLeft: '34px',
                    background: p.surface,
                  }}
                />
              </div>
            </div>

            {/* Brand Filter Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {['ALL', ...brands].map((brand) => {
                const active = activeBrandFilter === brand;
                return (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => setActiveBrandFilter(brand)}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: active ? 600 : 500,
                      background: active ? p.solidBg : p.surface,
                      color: active ? p.solidFg : p.textSec,
                      border: `1px solid ${active ? p.solidBg : p.border}`,
                      cursor: 'pointer',
                      transition: 'all 0.14s ease',
                    }}
                  >
                    {brand === 'ALL' ? `Todos (${allVehicles.length})` : brand}
                  </button>
                );
              })}
            </div>

            {/* Clean Editorial Vehicle Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
                gap: '16px',
              }}
            >
              {filteredVehicles.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleSelectVehicle(v)}
                  className="minimal-vehicle-card"
                  style={{
                    textAlign: 'left',
                    padding: '22px',
                    borderRadius: '14px',
                    background: p.surface,
                    border: `1px solid ${p.border}`,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '18px',
                    transition: 'border-color 0.16s ease, transform 0.16s ease',
                    color: p.text,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {BRAND_LOGOS[v.brand] && (
                        <img
                          src={BRAND_LOGOS[v.brand]}
                          alt={v.brand}
                          style={{
                            height: '22px',
                            width: 'auto',
                            objectFit: 'contain',
                            filter: isLight ? 'grayscale(100%) contrast(1.2)' : 'grayscale(100%) brightness(1.3)',
                            opacity: 0.85,
                          }}
                        />
                      )}
                      <span
                        className="mono"
                        style={{
                          fontSize: '0.68rem',
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                          color: p.textMuted,
                        }}
                      >
                        {v.brand} · {v.year}
                      </span>
                    </div>
                    <ArrowUpRight size={16} color={p.textMuted} />
                  </div>

                  <div>
                    <div
                      style={{
                        fontSize: '1.08rem',
                        fontWeight: 600,
                        letterSpacing: '-0.015em',
                        marginBottom: '6px',
                        color: p.text,
                      }}
                    >
                      {v.name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: p.textMuted }}>
                      {CATEGORY_LABEL[v.category] || v.category} · {v.badge}
                    </div>
                  </div>

                  <div
                    className="mono"
                    style={{
                      fontSize: '0.68rem',
                      color: p.textSec,
                      paddingTop: '12px',
                      borderTop: `1px solid ${p.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>Abrir plano 3D</span>
                    <span>→</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: MINIMALIST 3D CONFIGURATOR */}
        {step === 'CONFIGURE' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Top Vehicle Strip */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                paddingBottom: '16px',
                borderBottom: `1px solid ${p.border}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setStep('CATALOG')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 12px',
                    borderRadius: '8px',
                    background: p.surface,
                    border: `1px solid ${p.border}`,
                    color: p.textSec,
                    fontSize: '0.78rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={14} />
                  <span>Vehículos</span>
                </button>

                <div>
                  <div
                    className="mono"
                    style={{
                      fontSize: '0.66rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: p.textMuted,
                    }}
                  >
                    {vehicle.brand} · {vehicle.year}
                  </div>
                  <h1
                    style={{
                      margin: 0,
                      fontSize: '1.15rem',
                      fontWeight: 600,
                      letterSpacing: '-0.02em',
                      color: p.text,
                    }}
                  >
                    {vehicle.name}
                  </h1>
                </div>
              </div>

              <div className="minimal-desktop-only" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {sameBrandModels.length > 1 && (
                  <select
                    value={selectedVehicleId}
                    onChange={(e) => setSelectedVehicleId(e.target.value)}
                    aria-label="Cambiar modelo de la marca"
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      background: p.surface,
                      border: `1px solid ${p.border}`,
                      color: p.text,
                      fontSize: '0.78rem',
                      outline: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    {sameBrandModels.map((m) => (
                      <option
                        key={m.id}
                        value={m.id}
                        style={{ background: p.surface, color: p.text }}
                      >
                        {m.name} ({m.year})
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedPanelIds([])}
                  disabled={selectedPanelIds.length === 0}
                  className="minimal-pressable"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 12px',
                    borderRadius: '8px',
                    background: p.surface,
                    border: `1px solid ${p.border}`,
                    color: p.textSec,
                    fontSize: '0.78rem',
                    cursor: selectedPanelIds.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: selectedPanelIds.length === 0 ? 0.45 : 1,
                  }}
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
                  disabled={selectedPanelIds.length === 0}
                  className="minimal-pressable"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    background: p.solidBg,
                    color: p.solidFg,
                    border: `1px solid ${p.solidBg}`,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: selectedPanelIds.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: selectedPanelIds.length === 0 ? 0.45 : 1,
                  }}
                >
                  <Send size={13} />
                  <span>Enviar selección ({selectedPanelIds.length})</span>
                </button>
              </div>
            </div>

            {/* 2-Column Minimalist Layout: 3D Blueprint Hero + Clean Panel List */}
            <div
              className="minimal-config-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.9fr) minmax(290px, 1fr)',
                gap: '24px',
                alignItems: 'start',
              }}
            >
              {/* Left: Seamless 3D Blueprint Canvas + Quick Kits */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', minWidth: 0, maxWidth: '100%' }}>
                <div
                  style={{
                    borderRadius: '14px',
                    overflow: 'hidden',
                    border: `1px solid ${p.border}`,
                    background: p.bg,
                  }}
                >
                  <Vehicle3DShowroom
                    selectedPanelIds={selectedPanelIds}
                    onTogglePanel={togglePanel}
                    hoveredPanelId={hoveredPanelId}
                    onHoverPanel={setHoveredPanelId}
                    vehicleModelPath={vehicle.model3dPath}
                    vehicleName={vehicle.name}
                    visualStyle="minimalist"
                    theme={theme}
                  />
                </div>

                {/* Minimalist Quick Kits Strip (horizontal snap-scroll carousel on mobile) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div
                    className="mono"
                    style={{
                      fontSize: '0.68rem',
                      letterSpacing: '0.09em',
                      textTransform: 'uppercase',
                      color: p.textMuted,
                    }}
                  >
                    Coberturas sugeridas
                  </div>
                  <div
                    className="minimal-kits-track"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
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
                          className="minimal-kit-card minimal-pressable"
                          style={{
                            textAlign: 'left',
                            padding: '13px 14px',
                            borderRadius: '10px',
                            background: isSelected ? p.solidBg : p.surface,
                            color: isSelected ? p.solidFg : p.text,
                            border: `1px solid ${isSelected ? p.solidBg : p.border}`,
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                            transition: 'all 0.14s ease',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                              {preset.name}
                            </span>
                            <span
                              className="mono"
                              style={{
                                fontSize: '0.64rem',
                                opacity: isSelected ? 0.8 : 0.6,
                              }}
                            >
                              {preset.recommendedPanelIds.length}
                            </span>
                          </div>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              opacity: isSelected ? 0.82 : 0.68,
                              lineHeight: 1.35,
                            }}
                          >
                            {preset.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Clean Monochrome Panel Checklist */}
              <div
                style={{
                  background: p.surface,
                  border: `1px solid ${p.border}`,
                  borderRadius: '14px',
                  padding: '18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  minWidth: 0,
                  maxWidth: '100%',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 600, color: p.text }}>
                      Paneles
                    </h2>
                    <span style={{ fontSize: '0.74rem', color: p.textMuted }}>
                      {selectedPanelIds.length === 0
                        ? 'Tocá una pieza en el 3D o elegí de la lista'
                        : `${selectedPanelIds.length} ${selectedPanelIds.length === 1 ? 'pieza marcada' : 'piezas marcadas'}`}
                    </span>
                  </div>
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.7rem',
                      color: p.textSec,
                    }}
                  >
                    {selectedPanelIds.length}/{STANDARD_PANELS.length}
                  </span>
                </div>

                {/* Zone Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {[
                    { id: 'ALL', label: 'Todos' },
                    { id: 'FRONT', label: 'Frente' },
                    { id: 'SIDES', label: 'Laterales' },
                    { id: 'REAR_ROOF', label: 'Techo / Cola' },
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
                          fontSize: '0.7rem',
                          fontWeight: active ? 600 : 500,
                          background: active ? p.solidBg : p.surfaceAlt,
                          color: active ? p.solidFg : p.textSec,
                          border: `1px solid ${active ? p.solidBg : p.border}`,
                          cursor: 'pointer',
                        }}
                      >
                        {z.label}
                      </button>
                    );
                  })}
                </div>

                {/* Panel Items */}
                <div
                  className="minimal-panel-list"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    maxHeight: '430px',
                    overflowY: 'auto',
                    overscrollBehavior: 'contain',
                    paddingRight: '2px',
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
                          borderRadius: '8px',
                          background: isSelected
                            ? p.surfaceAlt
                            : isHovered
                            ? p.hoverBg
                            : 'transparent',
                          border: `1px solid ${isSelected ? p.borderStrong : 'transparent'}`,
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.1s ease',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: isSelected ? 600 : 400,
                            color: isSelected ? p.text : p.textSec,
                          }}
                        >
                          {panel.spanishName || panel.name}
                        </span>

                        <span
                          style={{
                            width: '17px',
                            height: '17px',
                            borderRadius: '4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            background: isSelected ? p.solidBg : 'transparent',
                            border: `1px solid ${isSelected ? p.solidBg : p.borderStrong}`,
                            color: p.solidFg,
                          }}
                        >
                          {isSelected && <Check size={11} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Primary CTA (Desktop only — mobile uses fixed sticky bottom bar) */}
                <div
                  className="minimal-desktop-only"
                  style={{
                    borderTop: `1px solid ${p.border}`,
                    paddingTop: '14px',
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
                    style={{
                      width: '100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '12px 16px',
                      borderRadius: '10px',
                      background: p.solidBg,
                      color: p.solidFg,
                      border: `1px solid ${p.solidBg}`,
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      cursor: selectedPanelIds.length === 0 ? 'not-allowed' : 'pointer',
                      opacity: selectedPanelIds.length === 0 ? 0.45 : 1,
                    }}
                  >
                    <Send size={14} />
                    <span>
                      Enviar selección al taller ({selectedPanelIds.length})
                    </span>
                  </button>
                  <p
                    style={{
                      margin: 0,
                      textAlign: 'center',
                      fontSize: '0.72rem',
                      color: p.textMuted,
                      lineHeight: 1.4,
                    }}
                  >
                    Recibirás la cotización y disponibilidad directamente por WhatsApp.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: MINIMALIST CONFIRMATION */}
        {step === 'SUCCESS' && submittedRequest && (
          <div
            style={{
              maxWidth: '540px',
              margin: '36px auto',
              width: '100%',
              background: p.surface,
              border: `1px solid ${p.border}`,
              borderRadius: '16px',
              padding: '36px 32px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '18px',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: p.surfaceAlt,
                border: `1px solid ${p.borderStrong}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: p.text,
              }}
            >
              <CheckCircle2 size={24} />
            </div>

            <div>
              <div
                className="mono"
                style={{
                  fontSize: '0.72rem',
                  color: p.textMuted,
                  letterSpacing: '0.1em',
                  marginBottom: '6px',
                }}
              >
                {submittedRequest.code}
              </div>
              <h2 style={{ margin: '0 0 8px 0', fontSize: '1.35rem', fontWeight: 600, color: p.text }}>
                Configuración enviada.
              </h2>
              <p style={{ margin: 0, color: p.textSec, fontSize: '0.88rem', lineHeight: 1.55 }}>
                Gracias, <strong style={{ color: p.text }}>{submittedRequest.clientName}</strong>. Recibimos tu selección para{' '}
                <strong style={{ color: p.text }}>{submittedRequest.vehicleName}</strong> y te responderemos al{' '}
                <strong style={{ color: p.text }}>{submittedRequest.clientPhone}</strong>.
              </p>
            </div>

            <div
              style={{
                width: '100%',
                background: p.surfaceAlt,
                border: `1px solid ${p.border}`,
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
              }}
            >
              <div
                className="mono"
                style={{
                  fontSize: '0.66rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: p.textMuted,
                  marginBottom: '8px',
                }}
              >
                Piezas seleccionadas ({submittedRequest.panelNames.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {submittedRequest.panelNames.map((name) => (
                  <span
                    key={name}
                    style={{
                      fontSize: '0.73rem',
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: p.surface,
                      border: `1px solid ${p.border}`,
                      color: p.text,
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
              style={{
                padding: '10px 18px',
                borderRadius: '8px',
                background: p.solidBg,
                color: p.solidFg,
                border: `1px solid ${p.solidBg}`,
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                marginTop: '4px',
              }}
            >
              Configurar otro vehículo
            </button>
          </div>
        )}
      </main>

      {/* Minimal Footer */}
      <footer
        style={{
          borderTop: `1px solid ${p.border}`,
          padding: '18px 28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          maxWidth: '1380px',
          width: '100%',
          margin: '0 auto',
          fontSize: '0.72rem',
          color: p.textMuted,
        }}
      >
        <span className="mono" style={{ letterSpacing: '0.06em' }}>
          ARMORCUT · CONFIGURADOR PPF
        </span>
        <PlusCarsLogo
          height={13}
          style={{
            filter: isLight ? 'invert(1) hue-rotate(180deg) contrast(1.15)' : 'none',
            opacity: 0.85,
          }}
        />
      </footer>

      {/* Native Mobile Sticky Bottom Bar (Step 2 only, thumb-reachable with safe-area-inset-bottom) */}
      {step === 'CONFIGURE' && (
        <div
          className="minimal-mobile-sticky-bar"
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 45,
            background: p.headerBg,
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            borderTop: `1px solid ${p.border}`,
            padding: '10px 16px calc(10px + env(safe-area-inset-bottom, 0px))',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <button
            type="button"
            onClick={() => setSelectedPanelIds([])}
            disabled={selectedPanelIds.length === 0}
            aria-label="Limpiar selección"
            className="minimal-pressable"
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: p.surface,
              border: `1px solid ${p.border}`,
              color: p.textSec,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              cursor: selectedPanelIds.length === 0 ? 'not-allowed' : 'pointer',
              opacity: selectedPanelIds.length === 0 ? 0.45 : 1,
            }}
          >
            <RotateCcw size={16} />
          </button>

          <button
            type="button"
            onClick={() => {
              setSubmitError(null);
              setIsSubmitModalOpen(true);
            }}
            disabled={selectedPanelIds.length === 0}
            className="minimal-pressable"
            style={{
              flex: 1,
              height: '42px',
              borderRadius: '10px',
              background: p.solidBg,
              color: p.solidFg,
              border: `1px solid ${p.solidBg}`,
              fontSize: '0.86rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: selectedPanelIds.length === 0 ? 'not-allowed' : 'pointer',
              opacity: selectedPanelIds.length === 0 ? 0.45 : 1,
            }}
          >
            <Send size={14} />
            <span>
              Enviar selección ({selectedPanelIds.length})
            </span>
          </button>
        </div>
      )}

      {/* Minimalist Submit Modal */}
      {isSubmitModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setIsSubmitModalOpen(false);
            }
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: p.modalBackdrop,
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '500px',
              maxHeight: '90dvh',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              background: p.surface,
              border: `1px solid ${p.border}`,
              borderRadius: '16px',
              color: p.text,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '18px 22px',
                borderBottom: `1px solid ${p.border}`,
              }}
            >
              <div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.66rem',
                    color: p.textMuted,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                  }}
                >
                  {vehicle.name} · {selectedPanels.length} paneles
                </div>
                <h3 style={{ margin: '3px 0 0 0', fontSize: '1.05rem', fontWeight: 600 }}>
                  Enviar al taller
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setIsSubmitModalOpen(false)}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: p.surfaceAlt,
                  border: `1px solid ${p.border}`,
                  color: p.textSec,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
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
              <div
                style={{
                  background: p.surfaceAlt,
                  border: `1px solid ${p.border}`,
                  borderRadius: '10px',
                  padding: '10px 12px',
                }}
              >
                <div style={{ fontSize: '0.7rem', color: p.textMuted, marginBottom: '6px' }}>
                  Selección actual:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {selectedPanels.map((sp) => (
                    <span
                      key={sp.id}
                      style={{
                        fontSize: '0.71rem',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: p.surface,
                        border: `1px solid ${p.border}`,
                        color: p.text,
                      }}
                    >
                      {sp.spanishName || sp.name}
                    </span>
                  ))}
                </div>
              </div>

              {submitError && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: '#ef4444',
                    fontSize: '0.78rem',
                  }}
                >
                  {submitError}
                </div>
              )}

              <div className="minimal-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.76rem' }}>
                  <span style={{ color: p.textSec }}>Nombre y Apellido *</span>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    enterKeyHint="next"
                    placeholder="Ej: Martín Gómez"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    style={inputStyle}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.76rem' }}>
                  <span style={{ color: p.textSec }}>WhatsApp / Teléfono *</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    autoComplete="tel"
                    enterKeyHint="next"
                    placeholder="Ej: +54 9 11 5555-1234"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    style={inputStyle}
                  />
                </label>
              </div>

              <div className="minimal-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.76rem' }}>
                  <span style={{ color: p.textSec }}>Email (opcional)</span>
                  <input
                    type="email"
                    autoComplete="email"
                    enterKeyHint="next"
                    placeholder="tu@email.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    style={inputStyle}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.76rem' }}>
                  <span style={{ color: p.textSec }}>Patente (opcional)</span>
                  <input
                    type="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    enterKeyHint="next"
                    placeholder="Ej: AG 123 CD"
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
                    style={inputStyle}
                  />
                </label>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '0.76rem' }}>
                <span style={{ color: p.textSec }}>Comentarios (opcional)</span>
                <textarea
                  rows={2}
                  placeholder="Preferencia de acabado (brillante o mate) o fecha estimada..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setIsSubmitModalOpen(false)}
                  disabled={isSubmitting}
                  style={{
                    padding: '9px 14px',
                    borderRadius: '8px',
                    background: p.surfaceAlt,
                    border: `1px solid ${p.border}`,
                    color: p.textSec,
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '9px 16px',
                    borderRadius: '8px',
                    background: p.solidBg,
                    color: p.solidFg,
                    border: `1px solid ${p.solidBg}`,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Send size={13} />
                  <span>{isSubmitting ? 'Enviando...' : 'Confirmar envío'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        .minimal-mobile-sticky-bar {
          display: none;
        }
        .minimal-pressable {
          transition: transform 110ms ease-out, opacity 120ms ease;
        }
        .minimal-pressable:active:not(:disabled) {
          transform: scale(0.97);
        }
        @media (hover: hover) and (pointer: fine) {
          .minimal-vehicle-card:hover {
            border-color: ${p.borderStrong} !important;
            transform: translateY(-2px);
          }
        }
        @media (max-width: 960px) {
          .minimal-config-grid {
            grid-template-columns: minmax(0, 1fr) !important;
            gap: 16px !important;
          }
        }
        @media (max-width: 768px) {
          .minimal-stepper-desktop,
          .minimal-desktop-only {
            display: none !important;
          }
          .minimal-header-inner {
            padding: 10px 16px !important;
          }
          .minimal-main {
            padding: 16px 14px 36px !important;
            gap: 16px !important;
          }
          .minimal-main.has-mobile-sticky-bar {
            padding-bottom: calc(88px + env(safe-area-inset-bottom, 0px)) !important;
          }
          .minimal-mobile-sticky-bar {
            display: flex !important;
          }
          .minimal-kits-track {
            display: flex !important;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            -webkit-overflow-scrolling: touch;
            gap: 10px !important;
            padding-bottom: 4px;
            scrollbar-width: none;
          }
          .minimal-kits-track::-webkit-scrollbar {
            display: none;
          }
          .minimal-kit-card {
            flex: 0 0 215px;
            scroll-snap-align: start;
          }
          .minimal-panel-list {
            max-height: none !important;
            overflow-y: visible !important;
          }
          .minimal-form-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};
