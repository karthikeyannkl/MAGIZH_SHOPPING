import React, { useState, useEffect } from 'react';
import {
  Search,
  Sparkles,
  Flame,
  Award,
  Clock,
  Star,
  Plus,
  ShoppingCart,
  ChevronRight,
  ChevronLeft,
  Filter,
  Check,
  Tag,
  ShieldCheck,
  Zap,
  Store,
  RefreshCw,
  ShoppingBag,
  Coins,
  Wallet,
  Crown,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { CategoryImage } from '../common/CategoryImage';
import { Product, ProductCategory, WeightVariant, CategoryInfo, PromotionalBanner } from '../../types';
import { FintechInteractiveCard, FintechCountUp, RevealSection, StaggerItem, m, smoothEase } from '../ui/MotionPrimitives';

interface HomePageProps {
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product, variant: WeightVariant, quantity: number) => void;
  onBuyNow: (product: Product, variant: WeightVariant, quantity: number) => void;
  onNavigateCategory: (category: ProductCategory) => void;
  onNavigatePartnerShops?: () => void;
  onNavigateTab?: (tab: string) => void;
  onOpenWalletCard?: (walletType: 'SHOPPING_CASH' | 'MG_COIN' | 'INCENTIVE') => void;
  onOpenAuth?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  onSelectProduct,
  onAddToCart,
  onBuyNow,
  onNavigateCategory,
  onNavigatePartnerShops,
  onNavigateTab,
  onOpenWalletCard,
  onOpenAuth,
}) => {
  const [products, setProducts] = useState<Product[]>(StorageService.getProducts());
  const [categories, setCategories] = useState<CategoryInfo[]>(StorageService.getCategories());
  const [banners, setBanners] = useState<PromotionalBanner[]>(StorageService.getBanners());
  const [mgStatus, setMgStatus] = useState<any | null>(() => StorageService.getCachedMgStatus());
  const [currentUser, setCurrentUser] = useState(() => StorageService.getCurrentUser());
  const isLoggedIn = Boolean(currentUser && currentUser.id && !currentUser.isGuest && currentUser.id !== 'cust-guest');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price-low' | 'price-high' | 'rating'>('featured');
  const [activeTab, setActiveTab] = useState<'all' | 'offers' | 'bestsellers' | 'premium'>('all');

  // Selected weight variants mapped by product ID
  const [selectedVariants, setSelectedVariants] = useState<Record<string, WeightVariant>>({});
  const [addedAlert, setAddedAlert] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Authoritative live catalog & promotional banners fetch directly from server backend
  const refreshCatalogFromBackend = async () => {
    try {
      setIsRefreshing(true);
      const [prodRes, catRes, banRes] = await Promise.all([
        fetch('/api/products').catch(() => null),
        fetch('/api/categories').catch(() => null),
        fetch('/api/banners').catch(() => null),
      ]);

      if (prodRes && prodRes.ok) {
        const prodData = await prodRes.json();
        if (prodData.products && Array.isArray(prodData.products)) {
          setProducts(prodData.products);
          StorageService.setProducts(prodData.products);
        }
      }

      if (catRes && catRes.ok) {
        const catData = await catRes.json();
        if (catData.categories && Array.isArray(catData.categories)) {
          setCategories(catData.categories);
        }
      }

      if (banRes && banRes.ok) {
        const banData = await banRes.json();
        const rawBanners = Array.isArray(banData.banners) ? banData.banners : Array.isArray(banData) ? banData : null;
        if (rawBanners) {
          setBanners(rawBanners);
        }
      }
    } catch (err) {
      console.warn('[HomePage] Failed to refresh live catalog:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    refreshCatalogFromBackend();
    if (isLoggedIn) {
      StorageService.syncUnifiedMemberProfile(currentUser.id);
    }
    const handleLiveBalanceRefresh = () => {
      const u = StorageService.getCurrentUser();
      if (u && u.id && !u.isGuest) {
        StorageService.syncUnifiedMemberProfile(u.id);
      }
    };
    window.addEventListener('magizh:credit-refresh', handleLiveBalanceRefresh);
    window.addEventListener('focus', handleLiveBalanceRefresh);
    return () => {
      window.removeEventListener('magizh:credit-refresh', handleLiveBalanceRefresh);
      window.removeEventListener('focus', handleLiveBalanceRefresh);
    };
  }, [currentUser?.id]);

  // Flash Sale Timer countdown (e.g. 5 hours 42 mins)
  const [timeLeft, setTimeLeft] = useState({ hours: 5, minutes: 42, seconds: 18 });

  useEffect(() => {
    const unsubProds = subscribe('productsChanged', (newProducts: Product[]) => {
      setProducts(newProducts);
    });
    const unsubCats = subscribe('categoriesChanged', (newCats: CategoryInfo[]) => {
      setCategories(newCats);
    });
    const unsubBans = subscribe('bannersChanged', (newBans: PromotionalBanner[]) => {
      setBanners(newBans);
    });
    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => {
      setMgStatus(st);
    });
    const unsubUser = subscribe('currentUserChanged', (u: any) => {
      setCurrentUser(u && u.id && !u.isGuest ? u : StorageService.getCurrentUser());
    });

    return () => {
      unsubProds();
      unsubCats();
      unsubBans();
      unsubMg();
      unsubUser();
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: prev.minutes - 1, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 12, minutes: 0, seconds: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Filter and sort products (only active products displayed in public catalog)
  const activeProducts = products.filter((p) => p.status !== 'archived');

  const filteredProducts = activeProducts.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.tamilName && p.tamilName.includes(searchQuery)) ||
      p.category.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;

    if (activeTab === 'offers') return matchesSearch && matchesCategory && p.isTodayOffer;
    if (activeTab === 'bestsellers') return matchesSearch && matchesCategory && p.isBestSeller;
    if (activeTab === 'premium') return matchesSearch && matchesCategory && p.isPremium;

    return matchesSearch && matchesCategory;
  });

  const sortedProducts = [...filteredProducts].sort((a, b) => {
    const priceA = (selectedVariants[a.id] || a.variants[0])?.price || 0;
    const priceB = (selectedVariants[b.id] || b.variants[0])?.price || 0;

    if (sortBy === 'price-low') return priceA - priceB;
    if (sortBy === 'price-high') return priceB - priceA;
    if (sortBy === 'rating') return b.rating - a.rating;
    return 0; // default featured
  });

  const handleVariantChange = (productId: string, variant: WeightVariant) => {
    setSelectedVariants((prev) => ({ ...prev, [productId]: variant }));
  };

  const handleAddToCartClick = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    const variant = selectedVariants[product.id] || product.variants[0];
    onAddToCart(product, variant, 1);
    setAddedAlert(`Added ${product.name} (${variant.weight}) to Cart!`);
    setTimeout(() => setAddedAlert(null), 2500);
  };

  const handleBuyNowClick = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    const variant = selectedVariants[product.id] || product.variants[0];
    onBuyNow(product, variant, 1);
  };

  // Active promotional banners from CMS (Filtered by active status, date validity, and orderIndex)
  const now = Date.now();
  const activeBanners = banners
    .filter((b) => {
      if (!b.active) return false;
      if (b.startDate && new Date(b.startDate).getTime() > now) return false;
      if (b.endDate && new Date(b.endDate).getTime() < now) return false;
      return true;
    })
    .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (activeBanners.length <= 1 || isPaused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % activeBanners.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [activeBanners.length, isPaused]);

  useEffect(() => {
    if (currentSlide >= activeBanners.length && activeBanners.length > 0) {
      setCurrentSlide(0);
    }
  }, [activeBanners.length, currentSlide]);

  const handlePrevSlide = () => {
    setCurrentSlide((prev) => (prev - 1 + activeBanners.length) % activeBanners.length);
  };
  const handleNextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % activeBanners.length);
  };

  const currentBanner = activeBanners[currentSlide] || activeBanners[0];

  const handleBannerClick = (banner?: PromotionalBanner) => {
    if (!banner) return;
    const link = (banner.linkUrl || '').trim();
    const titleLower = (banner.title || '').toLowerCase();
    const tagLower = (banner.tag || '').toLowerCase();

    // 1. External Web URL
    if (link.startsWith('http://') || link.startsWith('https://')) {
      window.open(link, '_blank');
      return;
    }

    // 2. Partner Franchise Stores Directory
    if (
      link === 'partner-shops' ||
      link === '#partner-shops' ||
      link.includes('partner') ||
      tagLower.includes('partner')
    ) {
      if (onNavigatePartnerShops) {
        onNavigatePartnerShops();
      } else if (onNavigateTab) {
        onNavigateTab('partner-shops');
      }
      return;
    }

    // 3. MG Coin Rewards / Referral / Wallet
    if (
      link === 'wallet' ||
      link === '#wallet' ||
      link === 'referral' ||
      link === 'coins' ||
      tagLower.includes('referral') ||
      tagLower.includes('coin')
    ) {
      if (onNavigateTab) {
        onNavigateTab('wallet');
      }
      return;
    }

    // 4. Specific Category Destination
    let targetCat = '';
    if (link.startsWith('category:')) {
      targetCat = link.replace('category:', '').trim();
    } else if (link.startsWith('#cat-') || link.startsWith('#category-')) {
      targetCat = link.replace(/^#(cat-|category-)/, '').trim();
    } else if (link === 'millets' || link === '#millets') {
      targetCat = 'Traditional Millet Products';
    } else {
      const matchCat = categories.find(
        (c) => c.name.toLowerCase() === link.toLowerCase() || c.id.toLowerCase() === link.toLowerCase()
      );
      if (matchCat) targetCat = matchCat.name;
    }

    if (targetCat) {
      setSelectedCategory(targetCat);
      setActiveTab('all');
      setTimeout(() => {
        const el = document.getElementById('products-section') || document.getElementById('catalog-anchor');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
      return;
    }

    // 5. Specific Product Destination
    if (link.startsWith('product:')) {
      const prodId = link.replace('product:', '').trim();
      const prod = products.find((p) => p.id === prodId);
      if (prod) {
        onSelectProduct(prod);
        return;
      }
    }

    // 6. Pongal Offer / Festival Special / Discount Deals
    if (
      link === 'offers' ||
      link === '#offers' ||
      link.includes('pongal') ||
      link.includes('festival') ||
      link.includes('discount') ||
      titleLower.includes('pongal') ||
      titleLower.includes('harvest') ||
      titleLower.includes('festival') ||
      titleLower.includes('offer') ||
      tagLower.includes('festival') ||
      tagLower.includes('harvest') ||
      tagLower.includes('special') ||
      tagLower.includes('offer')
    ) {
      setActiveTab('offers');
      setSelectedCategory('All');
      setTimeout(() => {
        const el = document.getElementById('products-section') || document.getElementById('catalog-anchor');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
      return;
    }

    // Default Fallback: Open Offers & scroll to Catalog
    setActiveTab('offers');
    setTimeout(() => {
      const el = document.getElementById('products-section') || document.getElementById('catalog-anchor');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const getBannerButtonLabel = (banner?: PromotionalBanner) => {
    if (!banner) return 'Explore Offers';
    const link = (banner.linkUrl || '').toLowerCase();
    const title = (banner.title || '').toLowerCase();
    const tag = (banner.tag || '').toLowerCase();

    if (link.includes('partner') || tag.includes('partner')) return 'Find Partner Stores';
    if (link.includes('wallet') || link.includes('coin') || tag.includes('coin')) return 'View MG Rewards';
    if (title.includes('pongal') || tag.includes('pongal')) return 'Explore Pongal Offers';
    if (title.includes('festival') || tag.includes('festival') || link.includes('festival')) return 'Explore Festival Offers';
    if (link.includes('category') || link.includes('millet') || title.includes('millet')) return 'Shop Traditional Millets';
    return 'Explore Offers & Deals';
  };

  return (
    <div className="pb-24 pt-2 max-w-7xl mx-auto px-3 sm:px-6 space-y-6">
      {/* Toast Alert */}
      {addedAlert && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-magizh-900 text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-bottom-5">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{addedAlert}</span>
        </div>
      )}

      {/* Search and Filter Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-darkbrown-700/60" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Millets, Idli Podi, Ghee, Thokku..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-cream-300 rounded-2xl text-xs sm:text-sm text-darkbrown-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-magizh-700 shadow-2xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2.5 text-xs text-gray-400 hover:text-gray-700"
            >
              Clear
            </button>
          )}
        </div>

        <select
          value={sortBy}
          onChange={(e: any) => setSortBy(e.target.value)}
          aria-label="Sort products"
          className="bg-white border border-cream-300 text-xs font-semibold text-darkbrown-900 rounded-2xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-magizh-700 shadow-2xs"
        >
          <option value="featured">Featured</option>
          <option value="price-low">Price: Low to High</option>
          <option value="price-high">Price: High to Low</option>
          <option value="rating">Top Rated</option>
        </select>
      </div>

      {/* THREE AUTHORITATIVE MG WALLET CARDS (ONE HORIZONTAL ROW ON MOBILE & DESKTOP — IMMEDIATELY ABOVE FESTIVAL BANNER) */}
      {isLoggedIn && mgStatus?.isMgMember && mgStatus?.wallets ? (
        <section aria-label="MG Member Three Wallets" className="space-y-2">
          <div className="flex items-center justify-between px-0.5 text-[10px] sm:text-xs">
            <span className="font-extrabold text-darkbrown-900 flex items-center gap-1.5 tracking-tight">
              <span className="w-5 h-5 rounded-lg bg-amber-100 border border-amber-300/80 flex items-center justify-center">
                <Crown className="w-3 h-3 text-amber-700 shrink-0" />
              </span>
              <span>My MG Wallets</span>
            </span>
            <span className="font-mono font-black text-amber-950 bg-gradient-to-r from-amber-100 to-orange-100 border border-amber-300/80 px-2.5 py-0.5 rounded-full shadow-2xs">
              ID: {mgStatus.memberId}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3.5 w-full" data-testid="home-dashboard-wallet-cards">
            {/* 1. SHOPPING CASH — EMERALD FINTECH MESH */}
            <FintechInteractiveCard
              data-testid="home-card-shopping-cash"
              delay={0}
              onClick={() => (onOpenWalletCard ? onOpenWalletCard('SHOPPING_CASH') : onNavigateTab?.('shopping-cash'))}
              className="min-w-0 fintech-mesh-emerald text-white rounded-2xl sm:rounded-3xl p-2.5 sm:p-4.5 shadow-fintech border border-emerald-400/30"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[8.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-emerald-100/95 leading-tight whitespace-nowrap">
                  Shopping Cash
                </span>
                <span className="hidden min-[375px]:flex w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 items-center justify-center shrink-0">
                  <ShoppingBag className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-100" />
                </span>
              </div>
              <div className="text-sm sm:text-2xl font-black mt-1.5 sm:mt-2 tabular-nums tracking-tight truncate">
                <FintechCountUp value={Number(mgStatus.wallets.shoppingCashBalance || 0)} prefix="₹" />
              </div>
              <div className="text-[9px] sm:text-[11px] font-semibold text-emerald-100/90 mt-1 flex items-center gap-0.5 truncate">
                <span>View Ledger</span>
                <ChevronRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </FintechInteractiveCard>

            {/* 2. MG COIN — AMBER/DARK ORANGE FINTECH MESH */}
            <FintechInteractiveCard
              data-testid="home-card-mg-coin"
              delay={0.06}
              onClick={() => (onOpenWalletCard ? onOpenWalletCard('MG_COIN') : onNavigateTab?.('mg-coins'))}
              className="min-w-0 fintech-mesh-orange text-white rounded-2xl sm:rounded-3xl p-2.5 sm:p-4.5 shadow-fintech-orange border border-amber-300/35"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[8.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amber-50/95 leading-tight whitespace-nowrap">
                  MG Coin
                </span>
                <span className="hidden min-[375px]:flex w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 items-center justify-center shrink-0">
                  <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-100" />
                </span>
              </div>
              <div className="text-sm sm:text-2xl font-black mt-1.5 sm:mt-2 tabular-nums tracking-tight truncate">
                <FintechCountUp value={Number(mgStatus.wallets.mgCoinBalance || 0)} />
              </div>
              <div className="text-[9px] sm:text-[11px] font-semibold text-amber-50/90 mt-1 flex items-center gap-0.5 truncate">
                <span>Coins &bull; History</span>
                <ChevronRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </FintechInteractiveCard>

            {/* 3. INCENTIVE — DEEP EMERALD/OBSIDIAN FINTECH MESH (TOTAL EARNINGS ONLY) */}
            <FintechInteractiveCard
              data-testid="home-card-incentive"
              delay={0.12}
              onClick={() => (onOpenWalletCard ? onOpenWalletCard('INCENTIVE') : onNavigateTab?.('incentive'))}
              className="min-w-0 fintech-mesh-obsidian text-white rounded-2xl sm:rounded-3xl p-2.5 sm:p-4.5 shadow-fintech border border-emerald-400/25"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[8.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 leading-tight whitespace-nowrap">
                  Incentive
                </span>
                <span className="hidden min-[375px]:flex w-6 h-6 sm:w-7 sm:h-7 rounded-xl bg-emerald-400/15 backdrop-blur-sm border border-emerald-400/25 items-center justify-center shrink-0">
                  <Wallet className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-300" />
                </span>
              </div>
              <div className="text-sm sm:text-2xl font-black mt-1.5 sm:mt-2 tabular-nums tracking-tight truncate">
                <FintechCountUp value={Number(mgStatus.wallets.totalEarnings ?? mgStatus.totalEarnings ?? 0)} prefix="₹" />
              </div>
              <div className="text-[9px] sm:text-[11px] font-semibold text-emerald-200/90 mt-1 flex items-center gap-0.5 truncate">
                <span>Total Earnings</span>
                <ChevronRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </FintechInteractiveCard>
          </div>
        </section>
      ) : (
        <div className="bg-gradient-to-r from-amber-50 via-white to-emerald-50 border border-amber-200 rounded-2xl px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-2xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Crown className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-darkbrown-900 truncate">
                Unlock Shopping Cash, MG Coins &amp; Incentive Dashboard
              </p>
              <p className="text-[10px] sm:text-[11px] text-gray-600 truncate">
                {isLoggedIn
                  ? 'Join MG Membership using your existing Magizh account — no second password needed.'
                  : 'Sign in or register to unlock MG Membership wallets and referral rewards.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isLoggedIn && onOpenAuth) onOpenAuth();
              else if (onNavigateTab) onNavigateTab('membership');
            }}
            className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-darkbrown-900 hover:bg-black text-amber-300 text-[11px] sm:text-xs font-black whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
          >
            {isLoggedIn ? 'Join MG →' : 'Sign In →'}
          </button>
        </div>
      )}

      {/* Dynamic Festival Hero Promotional Banner Slider (CMS Connected) */}
      <div
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-magizh-900 via-magizh-800 to-darkbrown-950 text-white p-5 sm:p-8 shadow-card border border-magizh-700/40 min-h-[220px] sm:min-h-[260px] flex flex-col justify-between group cursor-pointer hover:border-amber-400/60 transition-all"
        onClick={() => handleBannerClick(currentBanner)}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
        title={`Click to view: ${currentBanner?.title || 'Festival Offer'}`}
        role="button"
        tabIndex={0}
      >
        {/* Background poster image if provided */}
        {currentBanner?.imageUrl && (
          <div className="absolute inset-0 z-0">
            <img
              src={currentBanner.imageUrl}
              alt={currentBanner.title || 'Promotional Poster'}
              className="w-full h-full object-cover object-center brightness-60 transition-opacity duration-500 group-hover:scale-102"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/30" />
          </div>
        )}

        <div className="absolute top-0 right-0 -mr-8 -mt-8 w-48 h-48 bg-mgcoin-500/20 rounded-full blur-3xl pointer-events-none z-1" />
        <div className="absolute bottom-0 left-1/3 -mb-8 w-40 h-40 bg-magizh-500/20 rounded-full blur-2xl pointer-events-none z-1" />

        <div className="relative z-10 max-w-lg">
          <div className="inline-flex items-center gap-1.5 bg-gradient-to-r from-mgcoin-600 to-mgcoin-500 text-white text-[10px] sm:text-xs font-black uppercase px-3 py-1 rounded-full shadow-md mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{currentBanner?.tag || 'Festival Harvest Special'}</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight leading-tight">
            {currentBanner?.title || 'Magizh Pure Millets & Traditional Podi Delights'}
          </h1>
          <p className="text-xs sm:text-sm text-cream-200 mt-1.5 leading-relaxed">
            {currentBanner?.subtitle ||
              '100% Native Stone-Pounded Podis, Wood Pressed Oils & Farm-Direct Foxtail Noodles. Pay up to 50% using your MG Coins!'}
          </p>

          <div className="flex flex-wrap items-center gap-3 mt-4">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleBannerClick(currentBanner);
              }}
              className="bg-white hover:bg-cream-100 text-magizh-900 font-extrabold text-xs sm:text-sm px-4 py-2 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer transform active:scale-95"
            >
              <span>{getBannerButtonLabel(currentBanner)}</span>
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 bg-black/30 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 text-xs">
              <Zap className="w-3.5 h-3.5 text-mgcoin-400" />
              <span className="font-semibold text-cream-100">MG Coins = ₹1 Value</span>
            </div>
          </div>
        </div>

        {/* Carousel Navigation Arrows & Indicators if > 1 banner */}
        {activeBanners.length > 1 && (
          <div className="relative z-10 flex items-center justify-between gap-2 pt-4 mt-2">
            {/* Slide dots (capped on mobile so Next arrow is never pushed off-screen) */}
            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
              {activeBanners.length <= 6 ? (
                activeBanners.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentSlide(idx);
                    }}
                    className={`h-2 rounded-full transition-all cursor-pointer shrink-0 ${
                      idx === currentSlide ? 'w-6 bg-amber-400' : 'w-2 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                ))
              ) : (
                <span className="text-[11px] font-mono font-bold text-cream-200 bg-black/30 px-2.5 py-1 rounded-full border border-white/15">
                  {currentSlide + 1} / {activeBanners.length}
                </span>
              )}
            </div>

            {/* Prev / Next Buttons */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Previous Banner"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevSlide();
                }}
                className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center text-white transition-all cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next Banner"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextSlide();
                }}
                className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center text-white transition-all cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Local Partner Shops Spotlight Card */}
      {onNavigatePartnerShops && (
        <RevealSection delay={0.08}>
        <div className="fintech-mesh-obsidian text-white rounded-3xl p-4 sm:p-5 shadow-fintech border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-amber-300 border border-white/15 shrink-0 shadow-inner">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight">Shop In-Store at Local Partner Outlets</h3>
                <span className="bg-amber-400/20 text-amber-200 border border-amber-400/35 text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                  1 MG Coin = ₹1
                </span>
              </div>
              <p className="text-xs text-cream-200/90 mt-0.5 leading-relaxed">
                Visit approved grocery, organic &amp; millet partner shops in Chennai, Coimbatore &amp; Madurai. Pay up to 50% of your bill using MG Coins directly at the store counter!
              </p>
            </div>
          </div>

          <button
            onClick={onNavigatePartnerShops}
            className="bg-white hover:bg-cream-100 text-magizh-950 font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-md transition-all hover:-translate-y-0.5 active:scale-95 flex items-center gap-1.5 shrink-0 self-start sm:self-center cursor-pointer"
          >
            <span>Explore Partner Shops</span>
            <ChevronRight className="w-4 h-4 text-magizh-800" />
          </button>
        </div>
        </RevealSection>
      )}

      {/* Dynamic Category Icons Carousel (CMS Synced) */}
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-darkbrown-900">
              Browse Categories
            </h2>
            <p className="text-[11px] text-gray-500">Authentic South Indian natural lifestyle ({categories.length} categories)</p>
          </div>
          {selectedCategory !== 'All' && (
            <button
              onClick={() => setSelectedCategory('All')}
              className="text-xs font-bold text-mgcoin-700 hover:underline"
            >
              Show All
            </button>
          )}
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-2 no-scrollbar snap-x">
          <button
            onClick={() => setSelectedCategory('All')}
            className={`shrink-0 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all duration-200 border snap-start active:scale-95 ${
              selectedCategory === 'All'
                ? 'bg-magizh-800 text-white border-magizh-800 shadow-md'
                : 'bg-white text-darkbrown-900 border-cream-300 hover:border-magizh-300 hover:-translate-y-0.5'
            }`}
          >
            <span>All Items</span>
          </button>

          {categories
            .filter((c) => c.active)
            .map((cat) => {
              const isSelected = selectedCategory === cat.name;
              return (
                <button
                  key={cat.id}
                  data-testid={`customer-category-btn-${cat.id}`}
                  onClick={() => setSelectedCategory(cat.name)}
                  className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs font-semibold transition-all duration-200 border snap-start active:scale-95 ${
                    isSelected
                      ? 'bg-magizh-800 text-white border-magizh-800 shadow-md'
                      : 'bg-white text-darkbrown-900 border-cream-300 hover:border-magizh-300 hover:-translate-y-0.5'
                  }`}
                >
                  <CategoryImage icon={cat.icon} name={cat.name} size="sm" selected={isSelected} />
                  <div className="text-left">
                    <span className="block font-bold leading-tight">{cat.name}</span>
                    {cat.tamilName && (
                      <span className={`text-[10px] block leading-none ${isSelected ? 'text-cream-200' : 'text-gray-400'}`}>
                        {cat.tamilName}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
        </div>
      </div>

      {/* Today's Offers & Flash Sale Strip */}
      <div className="bg-gradient-to-r from-mgcoin-50 via-amber-50 to-orange-50 border border-mgcoin-300/60 rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-mgcoin-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <Flame className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-mgcoin-900 uppercase tracking-tight">
                Today's Flash Deals
              </span>
              <span className="bg-mgcoin-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                Up to 25% Off
              </span>
            </div>
            <p className="text-xs text-darkbrown-800">
              Extra 10% MG Coins credited on all orders completed today!
            </p>
          </div>
        </div>

        {/* Live Countdown */}
        <div className="flex items-center gap-1.5 self-start sm:self-center font-mono">
          <span className="text-xs font-semibold text-mgcoin-900 mr-1 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-mgcoin-700" />
            Ends in:
          </span>
          <div className="bg-white border border-mgcoin-300 rounded-lg px-2 py-1 text-xs font-extrabold text-mgcoin-900 shadow-2xs">
            {String(timeLeft.hours).padStart(2, '0')}h
          </div>
          <span className="font-black text-mgcoin-800">:</span>
          <div className="bg-white border border-mgcoin-300 rounded-lg px-2 py-1 text-xs font-extrabold text-mgcoin-900 shadow-2xs">
            {String(timeLeft.minutes).padStart(2, '0')}m
          </div>
          <span className="font-black text-mgcoin-800">:</span>
          <div className="bg-white border border-mgcoin-300 rounded-lg px-2 py-1 text-xs font-extrabold text-mgcoin-900 shadow-2xs">
            {String(timeLeft.seconds).padStart(2, '0')}s
          </div>
        </div>
      </div>

      {/* Product Section Filter Tabs */}
      <div id="products-section" className="flex border-b border-cream-300 gap-4 sm:gap-6 text-xs sm:text-sm font-bold overflow-x-auto scrollbar-none scroll-mt-20">
        <div
          onClick={() => setActiveTab('all')}
          className={`pb-2.5 border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'all'
              ? 'border-magizh-800 text-magizh-900 font-extrabold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>All Products ({filteredProducts.length})</span>
          <button
            type="button"
            title="Refresh Live Catalog"
            onClick={(e) => {
              e.stopPropagation();
              refreshCatalogFromBackend();
            }}
            className="p-1 text-gray-400 hover:text-magizh-800 hover:bg-cream-100 rounded-full transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin text-magizh-700' : ''}`} />
          </button>
        </div>
        <button
          onClick={() => setActiveTab('offers')}
          className={`pb-2.5 border-b-2 transition-all flex items-center gap-1 ${
            activeTab === 'offers'
              ? 'border-mgcoin-600 text-mgcoin-900 font-extrabold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-mgcoin-600" />
          Today's Offers
        </button>
        <button
          onClick={() => setActiveTab('bestsellers')}
          className={`pb-2.5 border-b-2 transition-all flex items-center gap-1 ${
            activeTab === 'bestsellers'
              ? 'border-magizh-800 text-magizh-900 font-extrabold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Award className="w-3.5 h-3.5 text-magizh-700" />
          Best Sellers
        </button>
        <button
          onClick={() => setActiveTab('premium')}
          className={`pb-2.5 border-b-2 transition-all flex items-center gap-1 ${
            activeTab === 'premium'
              ? 'border-amber-600 text-amber-900 font-extrabold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
          Magizh Premium
        </button>
      </div>

      {/* Product Grid: Exactly Two Cards Per Row on Mobile, Responsive on Desktop */}
      {sortedProducts.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-cream-300 p-6">
          <p className="text-sm font-bold text-gray-600">No products match your filters</p>
          <p className="text-xs text-gray-400 mt-1">Try clearing your search query or selecting a different category</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('All');
              setActiveTab('all');
            }}
            className="mt-3 px-4 py-2 bg-magizh-800 text-white rounded-xl text-xs font-bold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <m.div
          key={`${selectedCategory}-${activeTab}-${sortBy}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: smoothEase }}
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
        >
          {sortedProducts.map((product, prodIdx) => {
            const activeVariant = selectedVariants[product.id] || product.variants[0];
            const discountPercent =
              activeVariant.originalPrice > activeVariant.price
                ? Math.round(
                    ((activeVariant.originalPrice - activeVariant.price) / activeVariant.originalPrice) * 100
                  )
                : 0;
            const rewardRate = product.mgRewardPercentage || 5;
            const estCoinsEarned = Math.floor(activeVariant.price * (rewardRate / 100));

            return (
              <StaggerItem
                key={product.id}
                index={prodIdx}
                hoverLift
                onClick={() => onSelectProduct(product)}
                className="bg-white rounded-2xl sm:rounded-3xl border border-cream-300/90 hover:border-magizh-400/70 shadow-soft hover:shadow-card-hover transition-shadow duration-300 flex flex-col justify-between overflow-hidden group cursor-pointer"
              >
                <div>
                  {/* Image Container with Badges */}
                  <div className="relative aspect-square overflow-hidden bg-cream-50">
                    <img
                      src={product.images[0] || 'https://images.unsplash.com/photo-1612927601601-6638404737ce?auto=format&fit=crop&w=800&q=80'}
                      alt={product.name}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                      loading="lazy"
                    />

                    {/* Coming Soon badge */}
                    {(product.status === 'coming_soon' || activeVariant.isComingSoon) && (
                      <span className="absolute top-2 left-2 z-10 bg-amber-600 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-sm flex items-center gap-1 uppercase tracking-wider">
                        <Clock className="w-3 h-3" />
                        Coming Soon
                      </span>
                    )}

                    {/* Discount badge */}
                    {discountPercent > 0 && !(product.status === 'coming_soon' || activeVariant.isComingSoon) && (
                      <span className="absolute top-2 left-2 bg-mgcoin-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-md shadow-sm">
                        {discountPercent}% OFF
                      </span>
                    )}

                    {/* Premium / Bestseller badge */}
                    {product.isPremium && (
                      <span className="absolute top-2 right-2 bg-amber-500 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-md shadow-sm flex items-center gap-0.5">
                        <Sparkles className="w-2.5 h-2.5" />
                        PREMIUM
                      </span>
                    )}

                    {/* MG Coin Reward & Redemption Chip */}
                    <div className="absolute bottom-2 left-2 bg-white/95 backdrop-blur-xs text-mgcoin-700 border border-mgcoin-200 text-[10px] font-black px-1.5 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                      <span>🪙</span>
                      <span>+{estCoinsEarned} MG</span>
                      <span className="text-[9px] text-emerald-800 bg-emerald-100 px-1 py-0.2 rounded font-bold">
                        {product.mgCoinRedemptionPercentage !== undefined ? product.mgCoinRedemptionPercentage : 20}% Cap
                      </span>
                    </div>
                  </div>

                  {/* Product Details */}
                  <div className="p-2.5 sm:p-3">
                    <div className="flex items-center gap-1 text-[11px] text-amber-500 mb-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      <span className="font-bold text-darkbrown-800">{product.rating}</span>
                      <span className="text-gray-400 text-[10px]">({product.reviewsCount})</span>
                    </div>

                    <h3 className="font-bold text-xs sm:text-sm text-darkbrown-900 line-clamp-2 leading-tight group-hover:text-magizh-800 transition-colors">
                      {product.name}
                    </h3>
                    {product.tamilName && (
                      <p className="text-[10px] text-gray-500 font-medium truncate mt-0.5">
                        {product.tamilName}
                      </p>
                    )}

                    {/* Weight / Variant Selector */}
                    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                      <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">
                        Weight / Pack:
                      </label>
                      <select
                        value={activeVariant.weight}
                        aria-label={`Select weight variant for ${product.name}`}
                        onChange={(e) => {
                          const variant = product.variants.find((v) => v.weight === e.target.value);
                          if (variant) handleVariantChange(product.id, variant);
                        }}
                        className="w-full text-[11px] font-medium bg-cream-50 border border-cream-300 rounded-lg px-2 py-1 text-darkbrown-900 focus:outline-none focus:ring-1 focus:ring-magizh-700"
                      >
                        {product.variants.map((v) => (
                          <option key={v.weight} value={v.weight}>
                            {product.status === 'coming_soon' || v.isComingSoon ? v.weight : `${v.weight} - ₹${v.price}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Price Block / Coming Soon Notice (Strictly hide price when coming soon) */}
                    {product.status === 'coming_soon' || activeVariant.isComingSoon ? (
                      <div className="mt-2 py-1 px-2.5 bg-amber-50 rounded-lg border border-amber-200 text-amber-900 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="text-xs font-black uppercase tracking-wider">Coming Soon</span>
                      </div>
                    ) : (
                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-base sm:text-lg font-black text-magizh-900">
                          ₹{activeVariant.price}
                        </span>
                        {activeVariant.originalPrice > activeVariant.price && (
                          <span className="text-xs text-gray-400 line-through">
                            ₹{activeVariant.originalPrice}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions: Add to Cart and Buy Now */}
                <div className="p-2.5 sm:p-3 pt-0 flex gap-1.5">
                  {product.status === 'coming_soon' || activeVariant.isComingSoon ? (
                    <button
                      disabled
                      className="w-full py-1.5 sm:py-2 px-2 bg-amber-100 border border-amber-300 text-amber-900 rounded-xl text-[11px] font-black uppercase tracking-wider cursor-not-allowed flex items-center justify-center gap-1"
                    >
                      <Clock className="w-3.5 h-3.5 text-amber-700" />
                      <span>Coming Soon &bull; Available Shortly</span>
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={(e) => handleAddToCartClick(e, product)}
                        className="flex-1 py-1.5 sm:py-2 px-2 bg-cream-200 hover:bg-cream-300 text-darkbrown-900 rounded-xl text-[11px] font-bold transition-colors flex items-center justify-center gap-1 active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5 text-magizh-800" />
                        <span>Cart</span>
                      </button>
                      <button
                        onClick={(e) => handleBuyNowClick(e, product)}
                        className="flex-1 py-1.5 sm:py-2 px-2 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl text-[11px] font-extrabold shadow-sm transition-colors flex items-center justify-center gap-1 active:scale-95"
                      >
                        <span>Buy Now</span>
                      </button>
                    </>
                  )}
                </div>
              </StaggerItem>
            );
          })}
        </m.div>
      )}
    </div>
  );
};
