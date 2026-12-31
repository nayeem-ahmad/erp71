'use client';

import { useState, useEffect, useId, useRef, useCallback } from 'react';
import { api } from '@/lib/api';
import { useDismissOnClickOutside } from '@/lib/click-outside';
import { Search, Plus, X, History } from 'lucide-react';
import AnchoredDropdown from './AnchoredDropdown';
import RateHistoryPopover from './RateHistoryPopover';
import RateHistory, { lastRateFrom, useRateHistory, type RateHistoryType } from './RateHistory';

export const PRODUCT_SEARCH_SORT_KEY = 'erp71:product-search-sort';
export const PRODUCT_SEARCH_SORTS = ['sku', 'name', 'qty_sold'] as const;
export type ProductSearchSort = (typeof PRODUCT_SEARCH_SORTS)[number];

const SORT_LABELS: Record<ProductSearchSort, string> = {
    sku: 'SKU',
    name: 'Name',
    qty_sold: 'Most sold',
};

function readStoredSort(): ProductSearchSort {
    if (typeof window === 'undefined') return 'sku';
    try {
        const raw = window.localStorage.getItem(PRODUCT_SEARCH_SORT_KEY);
        if (raw === 'sku' || raw === 'name' || raw === 'qty_sold') return raw;
    } catch {
        // Private mode / blocked storage — stay on the default.
    }
    return 'sku';
}

function persistSort(sort: ProductSearchSort) {
    try {
        window.localStorage.setItem(PRODUCT_SEARCH_SORT_KEY, sort);
    } catch {
        // Same as the read path: a blocked store just means the choice is for this session.
    }
}

interface ProductSearchProps {
    onProductSelect: (
        product: any,
        options: { quantity: number; price: number; availableQty: number },
    ) => void;
    /** What the staged amount means for this document — a cost, not a price, on a purchase. */
    priceLabel?: string;
    placeholder?: string;
    /**
     * Seed for the staged amount. Defaults to the product's sale price; a
     * purchase passes the cost it wants to start from instead. `null` leaves
     * the box empty, so the operator has to type a figure.
     */
    initialPriceOf?: (product: any) => number | null;
    /**
     * Replace the seed with the last rate from `historyType`'s history once it
     * arrives — this party's if they have one, anyone's otherwise — unless the
     * operator has already typed over it. A purchase uses it so a line starts
     * at what the stock last cost, not at what it sells for.
     */
    seedPriceFromHistory?: boolean;
    /**
     * Show the last few rates the staged product traded at. Opt-in: quotation
     * and order entry share this component and have not asked for the hint, so
     * leaving it unset keeps them byte-for-byte as they were.
     */
    historyType?: RateHistoryType;
    /** The customer/supplier on the document, so their own rates lead the list. */
    historyPartyId?: string;
    historyPartyName?: string;
    /**
     * Warehouse the document draws from. Availability is shown for it alone;
     * unset, it is the total across every warehouse.
     */
    warehouseId?: string;
    /**
     * Flag a quantity above the stock on hand. On by default for documents
     * that draw stock down; a purchase brings goods in, so buying more than is
     * held is the normal case and it turns this off.
     */
    warnOverStock?: boolean;
    /**
     * Seed for the staged quantity. Defaults to 1. An exchange starts the
     * replacement at the quantity coming back.
     */
    initialQuantity?: number;
}

/**
 * Stock on hand in `warehouseId`, or across every warehouse the product is
 * stocked in when no warehouse is given.
 */
export function availableQtyOf(product: any, warehouseId?: string): number {
    if (!Array.isArray(product?.stocks)) return 0;
    return product.stocks
        .filter((stock: any) => !warehouseId || stock.warehouse_id === warehouseId)
        .reduce((sum: number, stock: any) => sum + Number(stock.quantity || 0), 0);
}

/**
 * Stock on hand per warehouse id. A cart line keeps this rather than a single
 * figure, so its availability can follow the warehouse after it is added.
 */
export function stockByWarehouseOf(product: any): Record<string, number> | undefined {
    if (!Array.isArray(product?.stocks)) return undefined;
    if (product.stocks.some((stock: any) => !stock.warehouse_id)) return undefined;
    const byWarehouse: Record<string, number> = {};
    for (const stock of product.stocks) {
        byWarehouse[stock.warehouse_id] = (byWarehouse[stock.warehouse_id] ?? 0) + Number(stock.quantity || 0);
    }
    return byWarehouse;
}

export default function ProductSearch({
    onProductSelect,
    priceLabel = 'Unit Price',
    placeholder = 'Add product — search by name, SKU, or code…',
    initialPriceOf,
    historyType,
    seedPriceFromHistory = false,
    historyPartyId,
    historyPartyName,
    warehouseId,
    warnOverStock = true,
    initialQuantity,
}: ProductSearchProps) {
    const [query, setQuery] = useState('');
    const [products, setProducts] = useState<any[]>([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const [loading, setLoading] = useState(false);
    const [highlight, setHighlight] = useState(0);
    const [sortBy, setSortBy] = useState<ProductSearchSort>(readStoredSort);
    // Product picked but not yet added — price/qty are confirmed here first.
    const [staged, setStaged] = useState<any>(null);
    const [stagedPrice, setStagedPrice] = useState('');
    const [stagedQty, setStagedQty] = useState('1');
    const [showHistory, setShowHistory] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const priceRef = useRef<HTMLInputElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const historyButtonRef = useRef<HTMLButtonElement>(null);
    const optionRefs = useRef<(HTMLDivElement | null)[]>([]);
    const productInputId = useId();

    // Warm the cache the moment a product is staged, so the history panel
    // paints its rows on the click rather than after a round trip. The hook
    // caches per product+party, so opening the panel re-reads, never re-fetches.
    const { data: stagedHistory } = useRateHistory(
        historyType && staged ? staged.id : undefined,
        historyType,
        historyPartyId,
    );
    // Whether the operator has typed in the price box since the product was staged.
    const priceTouched = useRef(false);

    useEffect(() => {
        if (!seedPriceFromHistory || !staged || priceTouched.current) return;
        const last = lastRateFrom(stagedHistory);
        if (last == null) return;
        setStagedPrice(String(last));
        // Keep the box ready to overtype, as it was when the seed went in.
        requestAnimationFrame(() => {
            if (document.activeElement === priceRef.current) priceRef.current?.select();
        });
    }, [seedPriceFromHistory, staged, stagedHistory]);

    // Fetch whenever the dropdown is open (including an empty query → browse all).
    useEffect(() => {
        if (!showDropdown) return;

        // Mark the list as loading now, not when the debounce fires: otherwise
        // the previous results (often an empty list) render under the new term
        // for 300ms, flashing "No products found" for a product that exists.
        setLoading(true);
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            const term = query.trim();
            try {
                // Empty term → backend returns the most-sold products so the list can
                // be browsed without typing. Use a larger limit when browsing.
                const data = await api.searchProductsByQuantity(term, term ? 20 : 50, sortBy);
                if (controller.signal.aborted) return;
                setProducts(data || []);
                setHighlight(0);
            } catch (error) {
                if (controller.signal.aborted) return;
                console.error('Failed to search products', error);
                setProducts([]);
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }, 300);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query, showDropdown, sortBy]);

    // Keep the highlighted row visible while arrowing through a long list.
    useEffect(() => {
        optionRefs.current[highlight]?.scrollIntoView({ block: 'nearest' });
    }, [highlight]);

    const isInside = useCallback(
        (target: Node) =>
            !!(
                dropdownRef.current?.contains(target)
                || inputRef.current?.contains(target)
            ),
        [],
    );
    useDismissOnClickOutside(showDropdown, isInside, () => setShowDropdown(false));

    const handleSelectProduct = (product: any) => {
        setStaged(product);
        const seededPrice = initialPriceOf ? initialPriceOf(product) : Number(product.price);
        priceTouched.current = false;
        setStagedPrice(seededPrice == null ? '' : String(Number.isFinite(seededPrice) ? seededPrice : 0));
        const seededQty = Math.trunc(Number(initialQuantity));
        setStagedQty(String(seededQty >= 1 ? seededQty : 1));
        setQuery('');
        setShowDropdown(false);
        // Let the staging row mount before moving focus into it.
        requestAnimationFrame(() => priceRef.current?.select());
    };

    const clearStaged = () => {
        setStaged(null);
        setStagedPrice('');
        setStagedQty('1');
        setShowHistory(false);
    };

    const handleAddStaged = () => {
        if (!staged) return;
        const quantity = parseFloat(stagedQty);
        const price = parseFloat(stagedPrice);
        if (!(quantity > 0) || !(price >= 0)) return;

        onProductSelect(staged, { quantity, price, availableQty: availableQtyOf(staged, warehouseId) });
        clearStaged();
        inputRef.current?.focus();
    };

    const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!showDropdown || products.length === 0) {
            if (e.key === 'ArrowDown') {
                setShowDropdown(true);
                e.preventDefault();
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlight((i) => (i + 1) % products.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlight((i) => (i - 1 + products.length) % products.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const product = products[highlight];
            if (product) handleSelectProduct(product);
        } else if (e.key === 'Escape') {
            setShowDropdown(false);
        }
    };

    const handleStagedKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleAddStaged();
        } else if (e.key === 'Escape') {
            clearStaged();
            inputRef.current?.focus();
        }
    };

    const stagedAvailable = staged ? availableQtyOf(staged, warehouseId) : 0;
    const stagedQtyNum = parseFloat(stagedQty) || 0;
    const overStock = warnOverStock && stagedQtyNum > stagedAvailable;
    const numberInput = 'px-2 py-1 border rounded text-sm text-end min-h-touch sm:min-h-0';

    return (
        <div className="flex flex-col gap-1">
            {/* One entry bar: product, unit amount, quantity, Add — and the
                history icon at the end. Everything needed to commit a line is
                on a single row, so the eye never leaves it.

                It wraps at every width rather than only below `sm`: pinned to
                one line it ran past the work area on a narrow laptop and the
                `overflow-hidden` there cut the Add button off the screen. */}
            <div className="flex flex-wrap items-end gap-1.5">
                {/* Takes whatever the fixed amount fields beside it leave, so
                    the bar reaches the edge of the work area instead of
                    stopping short of it on a wide screen. */}
                <div className="w-full sm:w-auto sm:grow sm:shrink sm:basis-[180px] sm:min-w-[180px]">
                    <label htmlFor={productInputId} className="block text-[11px] text-gray-500 mb-0.5">
                        Product
                    </label>
                    {/* The overlay icons and both panels hang off the input alone —
                        measured against the label as well they sat a caption's
                        height too high. */}
                    <div className="relative">
                        <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                        <input
                            ref={inputRef}
                            id={productInputId}
                            type="text"
                            // Once a product is staged the box shows what was picked
                            // and stops being a search field; the X hands it back.
                            value={staged ? staged.name : query}
                            readOnly={!!staged}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setShowDropdown(true);
                            }}
                            onFocus={() => { if (!staged) setShowDropdown(true); }}
                            onKeyDown={handleSearchKeyDown}
                            placeholder={placeholder}
                            aria-label="Product"
                            className={`w-full ps-8 ${staged ? 'pe-8' : 'pe-3'} py-1.5 border rounded text-sm focus:ring-1 focus:ring-blue-500 focus:border-transparent ${staged ? 'bg-blue-50 border-blue-200 font-medium text-gray-900' : ''}`}
                        />
                        {staged && (
                            <button
                                type="button"
                                onClick={() => { clearStaged(); inputRef.current?.focus(); }}
                                className="absolute end-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                                title="Clear product"
                                aria-label="Clear product"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}

                        {/* Results Dropdown */}
                        {showDropdown && !staged && (
                            <AnchoredDropdown anchorRef={inputRef} panelRef={dropdownRef} maxHeight={320}>
                                {/* Results already on screen stay while a refined
                                    search runs, so typing doesn't flicker; the
                                    empty message waits for a settled answer. */}
                                <div
                                    className="sticky top-0 z-10 flex items-center gap-1 border-b bg-gray-50 px-2 py-1.5"
                                    role="radiogroup"
                                    aria-label="Sort products"
                                >
                                    {PRODUCT_SEARCH_SORTS.map((option) => {
                                        const selected = sortBy === option;
                                        return (
                                            <button
                                                key={option}
                                                type="button"
                                                role="radio"
                                                aria-checked={selected}
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => {
                                                    setSortBy(option);
                                                    persistSort(option);
                                                }}
                                                className={`rounded px-2 py-1 text-xs min-h-touch sm:min-h-0 ${
                                                    selected
                                                        ? 'bg-blue-600 text-white'
                                                        : 'border border-gray-200 bg-white text-gray-600 hover:border-blue-400'
                                                }`}
                                            >
                                                {SORT_LABELS[option]}
                                            </button>
                                        );
                                    })}
                                </div>
                                {products.length === 0 ? (
                                    <div className="p-3 text-center text-gray-500 text-sm">
                                        {loading ? 'Searching...' : 'No products found'}
                                    </div>
                                ) : (
                                    <>
                                        {products.map((product, index) => {
                                            const stock = availableQtyOf(product, warehouseId);
                                            return (
                                                <div
                                                    key={product.id}
                                                    ref={(el) => { optionRefs.current[index] = el; }}
                                                    onClick={() => handleSelectProduct(product)}
                                                    onMouseEnter={() => setHighlight(index)}
                                                    className={`px-3 py-2 cursor-pointer border-b last:border-b-0 flex justify-between items-start gap-2 min-h-touch ${index === highlight ? 'bg-blue-50' : ''}`}
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <div className="font-medium text-gray-900 text-sm break-words line-clamp-2">{product.name}</div>
                                                        <div className="text-xs text-gray-600">
                                                            SKU: {product.sku || 'N/A'} | ৳{Number(product.price).toFixed(2)}
                                                            <span className={`ms-2 ${stock > 0 ? 'text-gray-500' : 'text-red-600'}`}>
                                                                Avail: {stock}
                                                            </span>
                                                            {product.qty_sold > 0 && (
                                                                <span className="text-emerald-600 ms-2">{product.qty_sold} sold</span>
                                                            )}
                                                            {product.subgroup && (
                                                                <span className="text-gray-400 ms-2">{product.group?.name} → {product.subgroup.name}</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <Plus className="mt-0.5 w-4 h-4 text-blue-600 flex-shrink-0" />
                                                </div>
                                            );
                                        })}
                                    </>
                                )}
                            </AnchoredDropdown>
                        )}

                        {/* Anchored to the product box rather than thrown over the
                            screen: the rate being decided stays visible three
                            fields to the right. */}
                        {historyType && showHistory && staged && (
                            <RateHistoryPopover
                                anchorRef={inputRef}
                                productId={staged.id}
                                productName={staged.name}
                                type={historyType}
                                partyId={historyPartyId}
                                partyName={historyPartyName}
                                anchorRefs={[historyButtonRef]}
                                onPickRate={(rate) => {
                                    priceTouched.current = true;
                            setStagedPrice(String(rate));
                                    requestAnimationFrame(() => priceRef.current?.select());
                                }}
                                onClose={() => setShowHistory(false)}
                            />
                        )}
                    </div>
                </div>

                {/* Price, quantity and Add travel together, so a bar too narrow
                    for one line breaks under the product box instead of
                    stranding Add on a row of its own. */}
                <div className="flex flex-wrap items-end gap-1.5">
                    <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-gray-500">{priceLabel}</span>
                        <input
                            ref={priceRef}
                            type="number"
                            min="0"
                            step="0.01"
                            value={stagedPrice}
                            disabled={!staged}
                            onChange={(e) => { priceTouched.current = true; setStagedPrice(e.target.value); }}
                            onKeyDown={handleStagedKeyDown}
                            aria-label={priceLabel}
                            className={`${numberInput} w-24 disabled:bg-gray-50 disabled:text-gray-400`}
                        />
                    </label>

                    <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-gray-500">Qty</span>
                        <input
                            type="number"
                            min="0"
                            step="any"
                            value={stagedQty}
                            disabled={!staged}
                            onChange={(e) => setStagedQty(e.target.value)}
                            onKeyDown={handleStagedKeyDown}
                            aria-label="Qty"
                            className={`${numberInput} w-20 disabled:bg-gray-50 disabled:text-gray-400 ${staged && overStock ? 'border-amber-400 text-amber-700' : ''}`}
                        />
                    </label>

                    <button
                        type="button"
                        onClick={handleAddStaged}
                        disabled={!staged}
                        className="px-3 py-1.5 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:bg-gray-300 min-h-touch sm:min-h-0"
                    >
                        Add
                    </button>

                    {historyType && (
                        <button
                            ref={historyButtonRef}
                            type="button"
                            onClick={() => setShowHistory((open) => !open)}
                            disabled={!staged}
                            title={staged ? 'Previous rates' : 'Pick a product to see its previous rates'}
                            aria-label="Previous rates"
                            className="px-2 py-1.5 rounded border border-gray-300 text-gray-500 hover:text-blue-600 hover:border-blue-400 hover:bg-blue-50 disabled:text-gray-300 disabled:border-gray-200 disabled:hover:bg-transparent min-h-touch sm:min-h-0"
                        >
                            <History className="w-4 h-4" />
                        </button>
                    )}
                </div>
            </div>

            {/* The rates this item has traded at, under the bar the moment a
                product is picked. The icon beside Add still opens the fuller
                panel; this is the glance that answers most of the question
                without one, while the price box is still in reach.

                Desktop only. Each row is a ≥44px touch target, so five of them
                push the line items table — the thing being worked in — off a
                phone screen. Below `sm` the icon goes back to being the way in,
                which is how this looked before the panel existed. Hidden in CSS
                rather than skipped in JS so a rotation needs no re-render. */}
            {historyType && staged && (
                <div className="hidden sm:block rounded border border-gray-200 bg-white px-2 py-1">
                    <RateHistory
                        productId={staged.id}
                        type={historyType}
                        partyId={historyPartyId}
                        variant="inline"
                        onPickRate={(rate) => {
                            priceTouched.current = true;
                            setStagedPrice(String(rate));
                            requestAnimationFrame(() => priceRef.current?.select());
                        }}
                    />
                </div>
            )}

            {/* Stock line for the staged product — kept off the entry row so the
                three inputs stay on one line at every width. */}
            {staged && (
                <div className="text-[11px] text-gray-600">
                    SKU: {staged.sku || 'N/A'}
                    <span className="mx-1.5 text-gray-300">·</span>
                    <span className={stagedAvailable > 0 ? '' : 'text-red-600'}>
                        Available {stagedAvailable}
                    </span>
                    {overStock && (
                        <span className="ms-1.5 text-amber-600">
                            — entering more than is in stock
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
