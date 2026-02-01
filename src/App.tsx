import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { Calculator, TrendingUp, DollarSign, Euro, Save, RefreshCw, Gem, Loader2, Database, Clock } from 'lucide-react';
import { GoldPriceService } from '@/lib/price-service';

// Constants
const TROY_OZ_TO_GRAMS = 31.1035;

// Initial Data
const INITIAL_SPOT_PRICE = 2030.50; // USD/oz (Fallback)
const INITIAL_SQUARE_RATE = 220.00; // DZD/USD (Parallel)
const INITIAL_EUR_RATE = 242.00; // DZD/EUR (For display)

// Making Charges (DZD per gram)
// Note: These are defaults for Gold. For other metals, we might want different defaults or just use 0.
const MAKING_CHARGES = {
  local: {
    '18k': 200,
    '21k': 300,
    '24k': 0,
  },
  italian: {
    '18k': 800,
    '21k': 900,
    '24k': 1000,
  }
};

const METAL_NAMES: Record<string, string> = {
  'XAU': 'Gold',
  'XAG': 'Silver',
  'XCU': 'Copper'
};

function App() {
  // Global State
  const [spotPrice, setSpotPrice] = useState<number>(INITIAL_SPOT_PRICE);
  const [squareRate, setSquareRate] = useState<number>(INITIAL_SQUARE_RATE); // USD Rate
  const [eurRate, setEurRate] = useState<number>(INITIAL_EUR_RATE); // EUR Rate (optional/display)
  const [isLoadingPrice, setIsLoadingPrice] = useState(false);

  // Cache & Usage Settings
  // Cache & Usage Settings
  // const [cacheDuration, setCacheDuration] = useState<number>(10); // Hours
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [apiUsage, setApiUsage] = useState<{ remaining: number, nextResetMs: number }>({ remaining: 10, nextResetMs: 0 });
  // const [resetCountdown, setResetCountdown] = useState<string>('');
  const [isEditingConfig, setIsConfigEditing] = useState(false);
  const [metal, setMetal] = useState<'XAU' | 'XAG' | 'XCU'>('XAU');

  // Calculator State
  const [weight, setWeight] = useState<string>(''); // string to handle empty input easily
  const [karat, setKarat] = useState<'18k' | '21k' | '24k'>('18k');
  const [origin, setOrigin] = useState<'local' | 'italian'>('local');

  // Load Settings & Price on Mount
  useEffect(() => {
    // 1. Load Local Settings
    const settings = GoldPriceService.getSettings();
    // setCacheDuration(settings.cacheHours);

    // 2. Check Price for selected metal
    const cached = GoldPriceService.getPriceRecord(metal);
    const now = Date.now();
    let shouldUseCache = false;

    if (cached) {
      const ageHours = (now - cached.timestamp) / (1000 * 60 * 60);
      if (ageHours < settings.cacheHours) {
        shouldUseCache = true;
      }
    }

    if (shouldUseCache && cached) {
      console.log(`Using valid cached price for ${metal}`);
      setSpotPrice(cached.price);
      setLastUpdated(cached.timestamp);
      refreshUsage();
    } else {
      console.log('Cache expired or missing, attempting fetch...');
      fetchSpotPrice();
    }
  }, [metal]);

  const refreshUsage = () => {
    const status = GoldPriceService.getUsageStatus();
    setApiUsage({ remaining: status.remaining, nextResetMs: status.nextResetMs });
  };

  // API Fetch Function
  const fetchSpotPrice = async () => {
    // Check Limits
    refreshUsage();
    const status = GoldPriceService.getUsageStatus();

    // If we have cached data, we might want to use it if we are throttled
    const cached = GoldPriceService.getPriceRecord(metal);

    // If quota exceeded, we MUST fail or use cache
    if (!status.allowed) {
      if (cached) {
        console.warn("Quota exceeded. Using cached data.");
        setSpotPrice(cached.price);
        setLastUpdated(cached.timestamp);
      }
      // Don't actually fetch
      return;
    }

    // Determine if we actually need to fetch (if not forced, check cache age again)
    // But usually this function is called when we *want* to fetch.

    setIsLoadingPrice(true);
    try {
      console.log(`Fetching fresh price for ${metal} from gold-api.com...`);
      const response = await fetch(`https://api.gold-api.com/price/${metal}`);
      const data = await response.json();

      if (data.price) {
        setSpotPrice(data.price);
        setLastUpdated(Date.now());

        // Log persistence
        GoldPriceService.savePrice(data.price, metal);
        GoldPriceService.logRequest();

        // Update UI stats
        refreshUsage();
      }
    } catch (error) {
      console.error("Failed to fetch gold price:", error);
      // Fallback to cache if available
      if (cached) {
        setSpotPrice(cached.price);
        setLastUpdated(cached.timestamp);
      }
    } finally {
      setIsLoadingPrice(false);
    }
  };

  // Derived Values
  const pricePerGram24k = (spotPrice / TROY_OZ_TO_GRAMS) * squareRate;

  const getPricePerGram = (k: '18k' | '21k' | '24k', org: 'local' | 'italian') => {
    const baseKaratPrice = (pricePerGram24k * parseInt(k.replace('k', ''))) / 24;
    // Safe access for making charges
    const chargeGroup = MAKING_CHARGES[org];
    const makingCharge = (chargeGroup && chargeGroup[k]) ? chargeGroup[k] : 0;

    return baseKaratPrice + makingCharge;
  };

  const currentUnitPrice = getPricePerGram(karat, origin);
  const totalPrice = weight ? parseFloat(weight) * currentUnitPrice : 0;
  const metalName = METAL_NAMES[metal] || metal;

  // Formatters
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-DZ', { style: 'currency', currency: 'DZD', maximumFractionDigits: 0 }).format(amount);
  };

  const formatTimeAgo = (timestamp: number | null) => {
    if (!timestamp) return 'Never';
    const minutes = Math.floor((Date.now() - timestamp) / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans pb-20">
      {/* Navigation / Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-amber-500 p-2 rounded-lg">
              <Gem className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 leading-none">GOLDERY</h1>
              <p className="text-xs text-slate-500 font-medium">Store Management</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Metal Selector in Header */}
            <Select value={metal} onValueChange={(v: any) => setMetal(v)}>
              <SelectTrigger className="w-[150px] h-9 bg-slate-50 border-slate-200 text-slate-900 font-medium focus:ring-amber-500">
                <SelectValue placeholder="Select Metal" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="XAU" className="font-medium">Gold (XAU)</SelectItem>
                <SelectItem value="XAG" className="font-medium">Silver (XAG)</SelectItem>
                <SelectItem value="XCU" className="font-medium">Copper (XCU)</SelectItem>
              </SelectContent>
            </Select>

            <div className="hidden sm:block w-px h-6 bg-slate-200 mx-1"></div>

            <Badge variant="outline" className="hidden sm:flex px-3 py-1 bg-slate-100 border-slate-200 text-slate-700 gap-2 items-center h-9">
              <Euro className="w-3.5 h-3.5" />
              <span className="font-semibold">1€ = {eurRate} DA</span>
            </Badge>
            <Badge variant="outline" className="hidden sm:flex px-3 py-1 bg-amber-50 border-amber-200 text-amber-800 gap-2 items-center h-9">
              <DollarSign className="w-3.5 h-3.5" />
              <span className="font-semibold">1$ = {squareRate} DA</span>
            </Badge>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          {/* Left Column: Stats & Config (4 cols) */}
          <div className="lg:col-span-4 space-y-6">

            {/* Configuration Panel */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Database className="w-5 h-5 text-slate-500" />
                  Data & Config
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto h-8 px-3 text-xs text-slate-500 hover:text-slate-900 bg-slate-100/50"
                    onClick={() => setIsConfigEditing(!isEditingConfig)}
                  >
                    {isEditingConfig ? 'Done' : 'Edit'}
                  </Button>
                </CardTitle>
                <CardDescription>
                  Manage connection & rates
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">

                {/* Spot Price Section */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <Label htmlFor="spot-price" className="text-xs uppercase font-bold text-slate-500">{metalName} Price (USD/oz)</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {lastUpdated ? formatTimeAgo(lastUpdated) : 'No Data'}
                      </span>
                    </div>
                  </div>
                  <div className="relative flex gap-2">
                    <div className="relative flex-1">
                      <DollarSign className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <Input
                        id="spot-price"
                        type="number"
                        value={spotPrice}
                        onChange={(e) => setSpotPrice(parseFloat(e.target.value) || 0)}
                        className={`pl-9 font-medium ${!isEditingConfig ? 'bg-slate-50 text-slate-500' : ''}`}
                        readOnly={!isEditingConfig}
                      />
                    </div>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => fetchSpotPrice()}
                      disabled={isLoadingPrice || apiUsage.remaining <= 0}
                      className={apiUsage.remaining <= 0 ? "opacity-50 cursor-not-allowed" : ""}
                      title={apiUsage.remaining <= 0 ? "Quota Exceeded" : "Force Refresh from API"}
                    >
                      {isLoadingPrice ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>

                <div className="w-full h-px bg-slate-100 my-2"></div>

                <div className="space-y-2">
                  <Label htmlFor="square-rate">Square Rate (USD → DZD)</Label>
                  <div className="relative">
                    <RefreshCw className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="square-rate"
                      type="number"
                      value={squareRate}
                      onChange={(e) => setSquareRate(parseFloat(e.target.value) || 0)}
                      className={`pl-9 font-medium ${!isEditingConfig ? 'bg-slate-50 text-slate-500' : ''}`}
                      readOnly={!isEditingConfig}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="eur-rate">Display Rate (EUR → DZD)</Label>
                  <div className="relative">
                    <Euro className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="eur-rate"
                      type="number"
                      value={eurRate}
                      onChange={(e) => setEurRate(parseFloat(e.target.value) || 0)}
                      className={`pl-9 font-medium ${!isEditingConfig ? 'bg-slate-50 text-slate-500' : ''}`}
                      readOnly={!isEditingConfig}
                    />
                  </div>
                </div>

                <Button className="w-full bg-slate-900 hover:bg-slate-800 text-white mt-2">
                  <Save className="w-4 h-4 mr-2" />
                  Save Settings
                </Button>
              </CardContent>
            </Card>

            {/* Global Stats Summary */}
            <div className="grid grid-cols-1 gap-4">
              <Card className="bg-amber-500 text-white border-none shadow-md">
                <CardHeader className="pb-2">
                  <CardTitle className="text-amber-100 text-sm font-medium uppercase tracking-wider">{metalName} 24K Base</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold tracking-tight">
                    {formatCurrency(pricePerGram24k)}
                    <span className="text-base font-normal text-amber-100 ml-1">/g</span>
                  </div>
                  <p className="text-amber-100 text-xs mt-1 opacity-80">
                    Raw Price (No Labor)
                  </p>
                </CardContent>
              </Card>

              <div className="grid grid-cols-2 gap-4">
                <Card className="border-slate-200">
                  <CardContent className="pt-6">
                    <div className="text-sm font-medium text-slate-500">18K Local</div>
                    <div className="text-xl font-bold text-slate-900 mt-1">
                      {formatCurrency(getPricePerGram('18k', 'local'))}
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-slate-200">
                  <CardContent className="pt-6">
                    <div className="text-sm font-medium text-slate-500">18K Italian</div>
                    <div className="text-xl font-bold text-slate-900 mt-1">
                      {formatCurrency(getPricePerGram('18k', 'italian'))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>

          </div>

          {/* Right Column: Calculator & Tables (8 cols) */}
          <div className="lg:col-span-8 space-y-8">

            {/* Vente Calculator */}
            <Card className="border-slate-200 shadow-lg overflow-hidden relative">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-400 to-amber-600"></div>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle className="text-2xl flex items-center gap-2">
                    <Calculator className="w-6 h-6 text-amber-500" />
                    Sales Calculator
                  </CardTitle>
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-emerald-200">
                    Live Updates
                  </Badge>
                </div>
                <CardDescription>Calculate final price based on weight, karat, and origin.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">

                <Tabs defaultValue="local" value={origin} onValueChange={(v) => setOrigin(v as 'local' | 'italian')} className="w-full">
                  <TabsList className="grid w-full grid-cols-2 mb-6">
                    <TabsTrigger value="local" className="data-[state=active]:bg-amber-100 data-[state=active]:text-amber-900">🇩🇿 Local {metalName}</TabsTrigger>
                    <TabsTrigger value="italian" className="data-[state=active]:bg-amber-100 data-[state=active]:text-amber-900">🇮🇹 Italian {metalName}</TabsTrigger>
                  </TabsList>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label className="text-slate-600">Karat Selection</Label>
                        <Select value={karat} onValueChange={(v: any) => setKarat(v)}>
                          <SelectTrigger className="h-12 text-lg">
                            <SelectValue placeholder="Select Karat" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="18k">18 Karat</SelectItem>
                            <SelectItem value="21k">21 Karat</SelectItem>
                            <SelectItem value="24k">24 Karat</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-slate-600">Weight (grams)</Label>
                        <Input
                          type="number"
                          placeholder="0.00"
                          className="h-12 text-lg font-medium"
                          value={weight}
                          onChange={(e) => setWeight(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 border border-slate-100 p-6 flex flex-col justify-center h-full">
                      <div className="text-sm font-medium text-slate-500 uppercase tracking-wide mb-2">Total Estimated Price</div>
                      <div className="text-4xl font-extrabold text-slate-900 tracking-tight text-center">
                        {formatCurrency(totalPrice)}
                      </div>
                      <div className="text-center mt-3 text-sm text-slate-400">
                        {weight || '0'}g × {formatCurrency(currentUnitPrice)}
                      </div>
                    </div>
                  </div>
                </Tabs>
              </CardContent>
            </Card>

            {/* Daily Price Table */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-2 border-b border-slate-100 bg-slate-50/50">
                <CardTitle className="text-lg flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-slate-500" />
                  Daily Reference Prices
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-slate-50/75">
                      <TableHead className="w-[100px]">Karat</TableHead>
                      <TableHead className="text-right">Local Market (DA/g)</TableHead>
                      <TableHead className="text-right">Italian Import (DA/g)</TableHead>
                      <TableHead className="text-right text-slate-400">Raw Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {['24k', '21k', '18k'].map((k) => {
                      const key = k as '24k' | '21k' | '18k';
                      const raw = (pricePerGram24k * parseInt(key.replace('k', ''))) / 24;
                      return (
                        <TableRow key={key} className="hover:bg-amber-50/30 transition-colors">
                          <TableCell className="font-bold text-slate-900 uppercase">{key}</TableCell>
                          <TableCell className="text-right font-medium">{formatCurrency(getPricePerGram(key, 'local'))}</TableCell>
                          <TableCell className="text-right font-medium">{formatCurrency(getPricePerGram(key, 'italian'))}</TableCell>
                          <TableCell className="text-right text-slate-400 font-mono text-xs">{formatCurrency(raw)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
