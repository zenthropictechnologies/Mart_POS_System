import React, { useState } from 'react';
import {
  Crown,
  ShoppingCart,
  Boxes,
  BarChart3,
  Monitor,
  ShieldCheck,
  Download,
  ArrowRight,
  Database,
  Sparkles,
  Zap,
  Sun,
  Moon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DownloadDesktopModal } from '@/components/ui/DownloadDesktopModal';

interface MartPosProductShowcaseProps {
  onProceedToLogin: () => void;
}

export function MartPosProductShowcase({ onProceedToLogin }: MartPosProductShowcaseProps): React.JSX.Element {
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const isLight = theme === 'light';

  return (
    <div className={`h-screen overflow-y-auto flex flex-col antialiased selection:bg-amber-500 selection:text-slate-950 relative overflow-x-hidden transition-colors ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'}`}>
      {/* Background Glows */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 left-1/3 w-[600px] h-[600px] bg-amber-500/10 rounded-full blur-[130px]" />
        <div className="absolute bottom-10 right-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[130px]" />
      </div>

      {/* Navigation Header */}
      <header className={`border-b backdrop-blur-md sticky top-0 z-40 ${isLight ? 'border-slate-200 bg-white/85' : 'border-slate-800/80 bg-slate-950/70'}`}>
        <div className="max-w-7xl mx-auto px-6 h-18 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-lg shadow-amber-500/20">
              <Crown className="h-6 w-6 fill-slate-950 stroke-[1.75]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`font-black text-lg tracking-tight uppercase ${isLight ? 'text-slate-900' : 'text-white'}`}>MartPOS</span>
                <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  Enterprise
                </span>
              </div>
              <p className={`text-[11px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Powered by Zenthropic Technologies</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTheme(isLight ? 'dark' : 'light')}
              className={`p-2 rounded-xl border text-xs font-semibold transition ${isLight ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100' : 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}
              title="Toggle Light/Dark Theme"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}
            </button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDownloadModal(true)}
              leftIcon={<Download className="h-4 w-4 text-amber-500" />}
              className={`text-xs hidden sm:inline-flex ${isLight ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100' : 'bg-slate-900 border-slate-800 hover:bg-slate-800'}`}
            >
              Download Desktop (.exe)
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={onProceedToLogin}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              className="bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-bold border-0 shadow-lg shadow-amber-500/20"
            >
              Sign In to Web Portal
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-7xl mx-auto px-6 py-12 relative z-10 w-full space-y-16">
        <div className="text-center max-w-3xl mx-auto space-y-6 pt-6">
          <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold shadow-sm ${isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-slate-900 border-slate-800 text-slate-300'}`}>
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-amber-600 dark:text-amber-400">MartPOS Product Showcase</span>
            <span className="text-slate-400">•</span>
            <span>Enterprise Retail Operating System</span>
          </div>

          <h1 className={`text-4xl sm:text-6xl font-black tracking-tight leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            The Complete Retail POS & <br />
            <span className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 bg-clip-text text-transparent">
              Cloud Inventory Engine
            </span>
          </h1>

          <p className={`text-base sm:text-lg leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
            Built for modern supermarkets, department stores, and retail marts. Zero floating-point math, 100% deterministic ledger accounting, sub-millisecond barcode checkout, and multi-branch cloud telemetry.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Button
              variant="primary"
              size="lg"
              onClick={onProceedToLogin}
              rightIcon={<ArrowRight className="h-5 w-5" />}
              className="w-full sm:w-auto bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-black text-base px-8 shadow-xl shadow-amber-500/20 hover:scale-[1.02] transition-transform"
            >
              Start 7-Day Free Trial
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => setShowDownloadModal(true)}
              leftIcon={<Monitor className="h-5 w-5 text-amber-500" />}
              className={`w-full sm:w-auto font-bold text-base px-6 ${isLight ? 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100' : 'bg-slate-900 border-slate-800 hover:bg-slate-800 text-white'}`}
            >
              Download Desktop App (.exe)
            </Button>
          </div>
        </div>

        {/* Feature Grid / Capabilities Uses Panel */}
        <div className="space-y-6">
          <div className="text-center">
            <h2 className={`text-xs font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Core Capabilities & Uses</h2>
            <p className={`text-xl font-black mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>Engineered For High-Volume Supermarkets</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* 1. Fast POS */}
            <div className={`p-6 rounded-3xl border hover:border-amber-500/50 transition-all duration-300 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800 shadow-xl'}`}>
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
                <ShoppingCart className="h-6 w-6" />
              </div>
              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Lightning Cashier POS</h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Rapid barcode scanning, instant keyboard shortcuts, multi-cart holding bills, and split tenders (Cash, Card, Digital Wallet).
              </p>
              <div className={`pt-2 border-t text-xs text-amber-600 dark:text-amber-400 font-mono flex items-center gap-1.5 ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
                <Zap className="h-3.5 w-3.5" />
                <span>Zero Latency Processing</span>
              </div>
            </div>

            {/* 2. Inventory & Stock Movements */}
            <div className={`p-6 rounded-3xl border hover:border-cyan-500/50 transition-all duration-300 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800 shadow-xl'}`}>
              <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                <Boxes className="h-6 w-6" />
              </div>
              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Traceable Inventory Ledger</h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Double-entry stock movements, supplier purchase orders, low stock warnings, batch lot tracking, and automated stock adjustments.
              </p>
              <div className={`pt-2 border-t text-xs text-cyan-600 dark:text-cyan-400 font-mono flex items-center gap-1.5 ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Zero Untraceable Losses</span>
              </div>
            </div>

            {/* 3. Financial Intelligence */}
            <div className={`p-6 rounded-3xl border hover:border-emerald-500/50 transition-all duration-300 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800 shadow-xl'}`}>
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <BarChart3 className="h-6 w-6" />
              </div>
              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Financial & Tax Reports</h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Profit margin calculations, customer credit (udhar) ledgers, supplier settlements, and exportable CSV/PDF Z-Reports.
              </p>
              <div className={`pt-2 border-t text-xs text-emerald-600 dark:text-emerald-400 font-mono flex items-center gap-1.5 ${isLight ? 'border-slate-100' : 'border-slate-800/80'}`}>
                <Database className="h-3.5 w-3.5" />
                <span>Integer Minor Money Safety</span>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop vs Web Dual Ecosystem */}
        <div className={`p-8 rounded-3xl border space-y-6 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-gradient-to-r from-slate-900 via-slate-900/90 to-amber-950/30 border-slate-800'}`}>
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 font-mono">
                Flexible Deployment
              </span>
              <h3 className={`text-2xl font-black mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>Available on Both Desktop & Cloud Web</h3>
              <p className={`text-xs mt-1 max-w-xl ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Use the high-speed Native Desktop App on checkout counters with direct printer integration, or manage your mart remotely from anywhere via the Web Portal.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowDownloadModal(true)}
                leftIcon={<Monitor className="h-4 w-4 text-amber-500" />}
                className={isLight ? 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100' : 'bg-slate-950 border-slate-700 text-white'}
              >
                Get Desktop App
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={onProceedToLogin}
                rightIcon={<ArrowRight className="h-4 w-4" />}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold border-0"
              >
                Sign In to Web
              </Button>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className={`border-t py-8 px-6 text-center text-xs relative z-10 flex flex-col items-center gap-2 ${isLight ? 'border-slate-200 bg-white' : 'border-slate-800/80'}`}>
        <p className={`font-semibold tracking-wide ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
          Powered by <span className="text-amber-600 dark:text-amber-400">Zenthropic Technologies</span> · Hyderabad, Sindh, Pakistan
        </p>
        <p className="text-slate-500">
          © 2026 Zenthropic Technologies (Pvt) Ltd. All Rights Reserved. MartPOS Enterprise.
        </p>
      </footer>

      {/* Download Modal */}
      <DownloadDesktopModal
        isOpen={showDownloadModal}
        onClose={() => setShowDownloadModal(false)}
        appName="MartPOS Enterprise Desktop"
        version="v0.1.0"
      />
    </div>
  );
}
