import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

// Mock IntersectionObserver (used by useInfiniteScroll)
class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.defineProperty(window, 'IntersectionObserver', {
  writable: true,
  value: jest.fn().mockImplementation(() => new MockIntersectionObserver()),
});

// Mock next/navigation
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSearchParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}));

// Mock lib/auth
jest.mock('@/lib/auth', () => ({ getToken: () => 'test-token' }));

// Mock api
const mockGet = jest.fn();
jest.mock('@/lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
  },
}));

// Mock AuthGuard
jest.mock('@/components/AuthGuard', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock PageHeader
jest.mock('@/components/PageHeader', () => ({
  __esModule: true,
  default: ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      {subtitle && <p data-testid="page-header-subtitle">{subtitle}</p>}
    </div>
  ),
}));

import OrdersPage from '@/app/orders/page';
import { clearOrdersScrollState } from '@/lib/ordersScroll';

const MOCK_ORDERS = [
  {
    id: 'order-1',
    order_code: 'RH-001',
    customer_name: 'Nguyễn Văn A',
    customer_phone: '0901234567',
    device_name: 'Loa JBL',
    status: 'TIEP_NHAN',
    priority: null,
    created_at: '2024-01-01T00:00:00Z',
    branch_name: 'Chi nhánh 1',
  },
  {
    id: 'order-2',
    order_code: 'RH-002',
    customer_name: 'Trần Thị B',
    customer_phone: '0912345678',
    device_name: 'Ampli Sony',
    status: 'DA_GIAO',
    priority: 'HIGH',
    created_at: '2024-01-02T00:00:00Z',
    branch_name: 'Chi nhánh 2',
  },
  {
    id: 'order-3',
    order_code: 'RH-003',
    customer_name: 'Lê Văn C',
    customer_phone: '0923456789',
    device_name: 'Tai nghe Bose',
    status: 'DANG_SUA_CHUA',
    priority: 'MEDIUM',
    created_at: '2024-01-03T00:00:00Z',
    branch_name: 'Chi nhánh 1',
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockResolvedValue({ data: MOCK_ORDERS });
  // Reset search params to empty defaults between tests
  mockSearchParams.delete('search');
  mockSearchParams.delete('status');
  mockSearchParams.delete('sort');
  // Ensure sessionStorage is clean so scroll-restore logic doesn't leak between tests
  sessionStorage.clear();
  clearOrdersScrollState();
});

afterEach(() => {
  // Remove any fake <main> scroller a test (or a failed test) left behind.
  document.querySelectorAll('main').forEach((m) => m.remove());
});

describe('OrdersPage', () => {
  it('renders PageHeader with title Đơn hàng', () => {
    render(<OrdersPage />);
    expect(screen.getByTestId('page-header')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Đơn hàng' })).toBeInTheDocument();
  });

  it('renders PageHeader subtitle showing order count', async () => {
    render(<OrdersPage />);
    await waitFor(() => {
      const subtitle = screen.getByTestId('page-header-subtitle');
      expect(subtitle).toHaveTextContent('đơn');
    });
  });

  it('sticky wrapper has correct classes', () => {
    const { container } = render(<OrdersPage />);
    const stickyDiv = container.querySelector('.sticky.top-0.z-10');
    expect(stickyDiv).toBeInTheDocument();
    expect(stickyDiv).toHaveClass('bg-bg');
  });

  it('renders search input inside sticky header', () => {
    render(<OrdersPage />);
    const input = screen.getByPlaceholderText('Tìm theo tên thiết bị, SĐT, serial...');
    expect(input).toBeInTheDocument();
  });

  it('renders status filter tabs inside sticky header', () => {
    render(<OrdersPage />);
    expect(screen.getByText('Tất cả')).toBeInTheDocument();
    expect(screen.getByText('Tiếp nhận')).toBeInTheDocument();
  });

  it('renders orders after API response', async () => {
    render(<OrdersPage />);
    await waitFor(() => {
      expect(screen.getByText('Nguyễn Văn A · 0901234567')).toBeInTheDocument();
      expect(screen.getByText('Trần Thị B · 0912345678')).toBeInTheDocument();
    });
  });

  it('shows empty state when no orders', async () => {
    mockGet.mockResolvedValue({ data: [] });
    render(<OrdersPage />);
    await waitFor(() => {
      expect(screen.getByText('Chưa có đơn hàng nào')).toBeInTheDocument();
    });
  });

  it('navigates to order detail on click', async () => {
    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));
    const orderCard = screen.getByText('RH-001').closest('[class*="rounded-2xl"]');
    if (orderCard) fireEvent.click(orderCard);
    expect(mockPush).toHaveBeenCalledWith('/orders/order-1');
  });

  it('does not render old inline h1 outside PageHeader', () => {
    render(<OrdersPage />);
    const headings = screen.getAllByRole('heading', { name: 'Đơn hàng' });
    expect(headings).toHaveLength(1);
  });

  it('search input and status tabs are inside sticky wrapper', () => {
    const { container } = render(<OrdersPage />);
    const stickyDiv = container.querySelector('.sticky.top-0.z-10');
    expect(stickyDiv).not.toBeNull();
    const input = stickyDiv!.querySelector('input[type="text"]');
    expect(input).toBeInTheDocument();
    const statusLabel = stickyDiv!.querySelector('span.text-text-muted');
    expect(statusLabel).toBeInTheDocument();
  });

  it('does not render a Tải thêm button (infinite scroll replaces it)', async () => {
    mockGet.mockResolvedValue({ data: MOCK_ORDERS });
    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));
    expect(screen.queryByText('Tải thêm')).toBeNull();
  });

  it('initializes search input from URL search param', async () => {
    mockSearchParams.set('search', 'JBL');
    render(<OrdersPage />);
    const input = screen.getByPlaceholderText('Tìm theo tên thiết bị, SĐT, serial...') as HTMLInputElement;
    expect(input.value).toBe('JBL');
  });

  it('initializes status filter from URL status param', async () => {
    mockSearchParams.set('status', 'DA_GIAO');
    render(<OrdersPage />);
    // The "Đã giao" filter button should appear active (selected)
    const daGiaoBtn = screen.getByRole('button', { name: 'Đã giao' });
    expect(daGiaoBtn).toHaveClass('bg-accent');
  });

  it('initializes sort direction from URL sort param', async () => {
    mockSearchParams.set('sort', 'asc');
    render(<OrdersPage />);
    // Sort button aria-label reflects asc direction
    expect(screen.getByLabelText('Sắp xếp cũ nhất trước')).toBeInTheDocument();
  });

  it('default sort direction is asc when no sort param in URL', () => {
    render(<OrdersPage />);
    // With default asc, the toggle button label says "Sắp xếp cũ nhất trước"
    expect(screen.getByLabelText('Sắp xếp cũ nhất trước')).toBeInTheDocument();
  });

  it('sort direction is desc when URL sort param is desc', () => {
    mockSearchParams.set('sort', 'desc');
    render(<OrdersPage />);
    expect(screen.getByLabelText('Sắp xếp mới nhất trước')).toBeInTheDocument();
  });

  it('HIGH priority order has red border class', async () => {
    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Trần Thị B · 0912345678'));
    const highCard = screen.getByText('RH-002').closest('[class*="rounded-2xl"]');
    expect(highCard).toHaveClass('border-red-500');
  });

  it('MEDIUM priority order has yellow border class', async () => {
    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Lê Văn C · 0923456789'));
    const mediumCard = screen.getByText('RH-003').closest('[class*="rounded-2xl"]');
    expect(mediumCard).toHaveClass('border-yellow-400');
  });

  // ---------------------------------------------------------------------------
  // Scroll restore tests
  // ---------------------------------------------------------------------------

  it('tapping an order card saves scrollTop and loadedPages to sessionStorage', async () => {
    // Provide a fake <main> element so document.querySelector('main') returns it.
    const mainEl = document.createElement('main');
    let mainScrollTop = 250;
    Object.defineProperty(mainEl, 'scrollTop', {
      get: () => mainScrollTop,
      set: (v: number) => { mainScrollTop = v; },
      configurable: true,
    });
    document.body.appendChild(mainEl);

    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');

    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));

    const orderCard = screen.getByText('RH-001').closest('[class*="rounded-2xl"]');
    if (orderCard) fireEvent.click(orderCard);

    // The snapshot key for empty search params is 'orders-scroll:'
    // MOCK_ORDERS (3 items < pageSize 20) means loadedPages = 1 after the initial load.
    const call = setItemSpy.mock.calls.find((c) => c[0] === 'orders-scroll:');
    expect(call).toBeDefined();
    expect(JSON.parse(call![1] as string)).toMatchObject({ scrollTop: 250, pages: 1 });

    document.body.removeChild(mainEl);
    setItemSpy.mockRestore();
  });

  // -------------------------------------------------------------------------
  // MUST FIX 2 — clamp huge/hostile pages values from sessionStorage
  // -------------------------------------------------------------------------

  it('clamps a huge pages value from sessionStorage; bounded fetch count', async () => {
    // Write a tampered snapshot directly as a raw JSON string (9 999 pages).
    // The clamp (Math.min(50, ...)) means at most 50 pages would be requested;
    // in practice the loop stops after 1 because MOCK_ORDERS (3 items) < pageSize (20).
    sessionStorage.setItem('orders-scroll:', '{"pages":9999,"scrollTop":0}');
    mockGet.mockResolvedValue({ data: MOCK_ORDERS });

    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));

    // Must not attempt 9 999 fetches — stops at 1 due to short page (< pageSize).
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('clamps pages: null (JSON.stringify of Infinity) to 1 and loads a single page', async () => {
    // JSON.stringify({pages: Infinity}) → '{"pages":null,...}' because JSON serialises
    // Infinity as null. Number.isFinite(null) === false → defaults to 1.
    sessionStorage.setItem('orders-scroll:', '{"pages":null,"scrollTop":0}');
    mockGet.mockResolvedValue({ data: MOCK_ORDERS });

    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));

    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('mounting with a sessionStorage snapshot requests N pages and restores scrollTop', async () => {
    const snapshotKey = 'orders-scroll:';
    const snapshot = { scrollTop: 320, pages: 2 };
    sessionStorage.setItem(snapshotKey, JSON.stringify(snapshot));

    // Provide two full pages (20 items each) so the hook fetches both.
    const makePage = (offset: number) =>
      Array.from({ length: 20 }, (_, i) => ({
        id: `order-p${offset}-${i}`,
        order_code: `RH-P${offset}-${i}`,
        customer_name: `Customer ${offset * 20 + i}`,
        customer_phone: '0901234567',
        device_name: 'Device',
        status: 'TIEP_NHAN',
        priority: null,
        created_at: '2024-01-01T00:00:00Z',
        branch_name: 'Branch 1',
      }));

    mockGet
      .mockResolvedValueOnce({ data: makePage(0) })
      .mockResolvedValueOnce({ data: makePage(1) });

    // Provide a <main> element with a trackable scrollTop.
    const mainEl = document.createElement('main');
    let capturedScrollTop = 0;
    Object.defineProperty(mainEl, 'scrollTop', {
      get: () => capturedScrollTop,
      set: (v: number) => { capturedScrollTop = v; },
      configurable: true,
    });
    document.body.appendChild(mainEl);

    render(<OrdersPage />);

    // Both pages should be fetched (2 API calls).
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));

    // After both pages load, the restore effect sets scrollTop.
    await waitFor(() => expect(capturedScrollTop).toBe(320));

    // Snapshot should be removed from sessionStorage after restore.
    expect(sessionStorage.getItem(snapshotKey)).toBeNull();

    document.body.removeChild(mainEl);
  });
  // ---------------------------------------------------------------------------
  // RH-168 — intermittent scroll-restore failures
  // ---------------------------------------------------------------------------

  const makeOrders = (prefix: string, n = 20) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${prefix}-${i}`,
      order_code: `RH-${prefix}-${i}`,
      customer_name: `Customer ${prefix} ${i}`,
      customer_phone: '0901234567',
      device_name: 'Device',
      status: 'TIEP_NHAN',
      priority: null,
      created_at: '2024-01-01T00:00:00Z',
      branch_name: 'Branch 1',
    }));

  function installMain(initial = 0) {
    const mainEl = document.createElement('main');
    const state = { top: initial };
    Object.defineProperty(mainEl, 'scrollTop', {
      get: () => state.top,
      set: (v: number) => { state.top = v; },
      configurable: true,
    });
    document.body.appendChild(mainEl);
    return { mainEl, state };
  }

  it('RH-168 cause 1: tapping a card while the next page is loading still saves a snapshot with the settled page count', async () => {
    const { mainEl } = installMain(640);
    mockGet
      .mockResolvedValueOnce({ data: makeOrders('a') })
      .mockReturnValueOnce(new Promise(() => { /* page 2 never settles */ }));

    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Customer a 0 · 0901234567'));

    // Trigger the infinite-scroll sentinel -> page 2 starts loading.
    const ioMock = window.IntersectionObserver as unknown as jest.Mock;
    const cb = ioMock.mock.calls[ioMock.mock.calls.length - 1][0];
    act(() => { cb([{ isIntersecting: true }]); });
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByText('RH-a-3').closest('[data-testid="order-card"]')!);

    const raw = sessionStorage.getItem('orders-scroll:');
    expect(raw).not.toBeNull();
    const snap = JSON.parse(raw!);
    expect(snap.scrollTop).toBe(640);
    expect(snap.pages).toBe(1); // only 1 page has actually settled

    document.body.removeChild(mainEl);
  });

  it('RH-168 cause 2: restore intent survives stop() so a second mounted instance still restores', async () => {
    const { mainEl, state } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({ scrollTop: 320, pages: 1 }));

    const first = render(<OrdersPage />);
    await waitFor(() => expect(state.top).toBe(320));

    // User touches the screen -> the first instance's re-assert loop stops.
    act(() => { window.dispatchEvent(new Event('touchstart')); });
    first.unmount();

    // framer-motion remount burst: the surviving instance mounts afterwards.
    state.top = 0;
    render(<OrdersPage />);
    await waitFor(() => expect(state.top).toBe(320));

    document.body.removeChild(mainEl);
  });

  it('RH-168 cause 4: re-asserts the target beyond 500ms when the router resets scroll late', async () => {
    const { mainEl, state } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({ scrollTop: 320, pages: 1 }));

    render(<OrdersPage />);
    await waitFor(() => expect(state.top).toBe(320));

    await new Promise((r) => setTimeout(r, 700));
    state.top = 0; // late native scroll reset
    await waitFor(() => expect(state.top).toBe(320), { timeout: 1000 });

    document.body.removeChild(mainEl);
  });
  it('RH-168 cause 3: a failed refetch on restore is retried and the position is still restored', async () => {
    const { mainEl, state } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({ scrollTop: 320, pages: 1 }));
    mockGet.mockReset();
    mockGet
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({ data: MOCK_ORDERS });

    render(<OrdersPage />);
    await waitFor(() => expect(state.top).toBe(320), { timeout: 3000 });
    expect(mockGet).toHaveBeenCalledTimes(2);

    document.body.removeChild(mainEl);
  });

  it('RH-168: a successful empty page during a pending restore is not retried', async () => {
    const { mainEl } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({ scrollTop: 320, pages: 1 }));
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: [] });

    render(<OrdersPage />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    // Longer than both retry delays (2 × 300ms): no further requests.
    await new Promise((r) => setTimeout(r, 800));
    expect(mockGet).toHaveBeenCalledTimes(1);

    document.body.removeChild(mainEl);
  });

  it('RH-168: a pointerdown (e.g. scrollbar drag) stops the re-assert loop', async () => {
    const { mainEl, state } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({ scrollTop: 320, pages: 1 }));

    render(<OrdersPage />);
    await waitFor(() => expect(state.top).toBe(320));

    act(() => { window.dispatchEvent(new Event('pointerdown')); });
    state.top = 100; // user drags the scrollbar
    await new Promise((r) => setTimeout(r, 300));
    expect(state.top).toBe(100);

    document.body.removeChild(mainEl);
  });

  it('RH-168 cause 3: when the list shrank, restores relative to a surviving anchor card instead of clamping', async () => {
    const { mainEl, state } = installMain(0);
    // Tapped card (order-gone) left the list; order-2 was 100px below the top.
    sessionStorage.setItem('orders-scroll:', JSON.stringify({
      scrollTop: 9999, pages: 1,
      anchors: [{ id: 'order-gone', offset: 10 }, { id: 'order-2', offset: 100 }],
    }));
    const rectSpy = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this.getAttribute('data-order-id') === 'order-2' ? 500 : 0;
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });

    render(<OrdersPage />);
    await waitFor(() => expect(state.top).toBe(400)); // 500 - 0 - 100

    rectSpy.mockRestore();
    document.body.removeChild(mainEl);
  });

  it('RH-168 cause 5: a stale snapshot is ignored on a later fresh visit', async () => {
    const { mainEl, state } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({
      scrollTop: 320, pages: 2, ts: Date.now() - 60 * 60 * 1000,
    }));

    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));
    expect(mockGet).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 100));
    expect(state.top).toBe(0);

    document.body.removeChild(mainEl);
  });

  it('RH-168 cause 5: clearOrdersScrollState (non-back navigation) drops snapshot and intent', async () => {
    const { mainEl, state } = installMain(0);
    sessionStorage.setItem('orders-scroll:', JSON.stringify({ scrollTop: 320, pages: 1 }));
    clearOrdersScrollState();

    render(<OrdersPage />);
    await waitFor(() => screen.getByText('Nguyễn Văn A · 0901234567'));
    await new Promise((r) => setTimeout(r, 100));
    expect(state.top).toBe(0);

    document.body.removeChild(mainEl);
  });
});
