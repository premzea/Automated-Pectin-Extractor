import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ActiveRunScreen from '../ActiveRunScreen';

// Mock recharts to avoid rendering SVGs in vitest
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  LineChart: () => <div>LineChart</div>,
  Line: () => <div />,
  XAxis: () => <div />,
  YAxis: () => <div />,
  CartesianGrid: () => <div />,
  Tooltip: () => <div />,
  Legend: () => <div />
}));

const mockRunConfig = {
  runName: 'TestBatch-1',
  isSimulated: true
};

describe('ActiveRunScreen Digital Twin Panel', () => {
  let originalFetch;
  
  beforeEach(() => {
    originalFetch = global.fetch;
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'sent' })
    });
  });
  
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('renders Digital Twin Panel when isSimulated is true', () => {
    render(<ActiveRunScreen runConfig={mockRunConfig} onFinishRun={() => {}} onCancelRun={() => {}} />);
    expect(screen.getByText('Digital Twin Panel')).toBeInTheDocument();
    expect(screen.getByText('Temp Noise (σ)')).toBeInTheDocument();
  });

  it('calls POST /api/sim/parameters when noise slider changes', async () => {
    render(<ActiveRunScreen runConfig={mockRunConfig} onFinishRun={() => {}} onCancelRun={() => {}} />);
    
    // Find sliders
    const sliders = screen.getAllByRole('slider');
    const tempNoiseSlider = sliders[0];
    
    // Change value
    fireEvent.change(tempNoiseSlider, { target: { value: '2.5' } });
    
    // Verify API call
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('http://127.0.0.1:5000/api/sim/parameters', expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: expect.stringContaining('"temperature_noise":2.5')
      }));
    });
  });
});
