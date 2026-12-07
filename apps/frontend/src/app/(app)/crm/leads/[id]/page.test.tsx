'use client';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LeadDetailPage from './page';

jest.mock('next/link', () => {
    const MockLink = ({ children, href }: any) => <a href={href}>{children}</a>;
    MockLink.displayName = 'Link';
    return MockLink;
});

const push = jest.fn();
jest.mock('next/navigation', () => ({
    useParams: () => ({ id: 'lead-1' }),
    useRouter: () => ({ push }),
}));

jest.mock('@/components/crm/CrmActivityPanel', () => ({
    __esModule: true,
    default: () => <div data-testid="activity-panel" />,
}));

jest.mock('@/lib/api', () => ({
    api: {
        getLead: jest.fn(),
        updateLead: jest.fn(),
        convertLead: jest.fn(),
        deleteLead: jest.fn(),
        getCrmAssignees: jest.fn().mockResolvedValue([]),
        getCustomFields: jest.fn().mockResolvedValue([]),
        getLeadTaxonomy: jest.fn().mockResolvedValue([]),
        getCrmMessageTemplates: jest.fn().mockResolvedValue([]),
        getContacts: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { api } = require('@/lib/api');

const lead = {
    id: 'lead-1',
    name: 'Karim Traders',
    mobile: '01700000000',
    email: null,
    status: 'NEW',
    source: 'WALK_IN',
    source_id: 'src-1',
    sourceOption: { id: 'src-1', name: 'Walk-in' },
    category: null,
    category_id: null,
    priority: 'MEDIUM',
    next_step: 'Call back Thursday',
    next_step_date: '2026-09-01T10:00:00.000Z',
    next_step_assigned_to: 'user-9',
    custom_fields: null,
};

/** `Field` renders its label unassociated with the control, so there is no
 *  accessible name to query by — same lookup the new-lead page tests use. */
function fieldControl(label: string): HTMLElement {
    const labelEl = screen.getByText((_, el) => (
        el?.tagName === 'LABEL' && (el.textContent ?? '').trim().startsWith(label)
    ));
    const control = labelEl.parentElement?.querySelector('input, select, textarea');
    if (!control) throw new Error(`No control under label "${label}"`);
    return control as HTMLElement;
}

describe('LeadDetailPage — save', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getLead.mockResolvedValue(lead);
        api.updateLead.mockResolvedValue({ ...lead, name: 'Karim & Sons' });
    });

    it('does not send next_step fields when saving an edited lead', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));
        const nameInput = screen.getByDisplayValue('Karim Traders');
        fireEvent.change(nameInput, { target: { value: 'Karim & Sons' } });
        fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

        await waitFor(() => expect(api.updateLead).toHaveBeenCalled());
        const [, payload] = api.updateLead.mock.calls[0];
        expect(payload.name).toBe('Karim & Sons');
        expect(payload).not.toHaveProperty('next_step');
        expect(payload).not.toHaveProperty('next_step_date');
        expect(payload).not.toHaveProperty('next_step_assigned_to');
    });

    it('does not show next-step inputs on the edit form', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));

        // Unique to the edit form (the read-only card uses "Next Step", not this).
        expect(screen.queryByText('Next Step Date')).not.toBeInTheDocument();
        expect(screen.queryByText('Assigned To')).not.toBeInTheDocument();
    });
});

describe('LeadDetailPage — owner and address', () => {
    const owned = { ...lead, address: '12 Gulshan Ave, Dhaka', assigned_to: 'user-2', assignee: { id: 'user-2', name: 'Rifat' } };

    beforeEach(() => {
        jest.clearAllMocks();
        api.getLead.mockResolvedValue(owned);
        api.updateLead.mockResolvedValue(owned);
        api.getCrmAssignees.mockResolvedValue([
            { userId: 'user-1', name: 'Nayeem' },
            { userId: 'user-2', name: 'Rifat' },
        ]);
    });

    it('names the owner in the contact column, without opening the editor', async () => {
        render(<LeadDetailPage />);

        // Label and value are separate <dt>/<dd> nodes in the narrow left column.
        expect(await screen.findByText('Lead Owner')).toBeInTheDocument();
        expect(screen.getByText('Rifat')).toBeInTheDocument();
        expect(screen.getByText('12 Gulshan Ave, Dhaka')).toBeInTheDocument();
    });

    it('loads the saved owner and address into the edit form and saves changes to both', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));

        await waitFor(() => expect(screen.getByDisplayValue('12 Gulshan Ave, Dhaka')).toBeInTheDocument());
        const owner = fieldControl('Lead Owner') as HTMLSelectElement;
        expect(owner.value).toBe('user-2');

        fireEvent.change(owner, { target: { value: 'user-1' } });
        fireEvent.change(screen.getByDisplayValue('12 Gulshan Ave, Dhaka'), { target: { value: '9 Banani Rd, Dhaka' } });
        fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

        await waitFor(() => expect(api.updateLead).toHaveBeenCalled());
        const [, payload] = api.updateLead.mock.calls[0];
        expect(payload.assigned_to).toBe('user-1');
        expect(payload.address).toBe('9 Banani Rd, Dhaka');
    });
});

describe('LeadDetailPage — photo', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('shows the lead photo in the identity bar when one is saved', async () => {
        api.getLead.mockResolvedValue({ ...lead, photo_url: 'https://res.cloudinary.com/demo/lead.jpg' });
        render(<LeadDetailPage />);

        const photo = await screen.findByRole('img', { name: 'Karim Traders' });
        expect(photo).toHaveAttribute('src', 'https://res.cloudinary.com/demo/lead.jpg');
        expect(screen.queryByText('KT')).not.toBeInTheDocument();
    });

    it('falls back to initials when the lead has no photo', async () => {
        api.getLead.mockResolvedValue({ ...lead, photo_url: null });
        render(<LeadDetailPage />);

        expect(await screen.findByText('KT')).toBeInTheDocument();
        expect(screen.queryByRole('img', { name: 'Karim Traders' })).not.toBeInTheDocument();
    });
});

describe('LeadDetailPage — convert and delete', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.getLead.mockResolvedValue(lead);
        jest.spyOn(window, 'confirm').mockReturnValue(true);
        jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('opens the new customer once the lead is converted', async () => {
        api.convertLead.mockResolvedValue({ lead: { ...lead, status: 'CONVERTED' }, customer: { id: 'cust-9' } });
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: 'Convert to Customer' }));

        await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining('cust-9')));
        expect(window.alert).not.toHaveBeenCalled();
    });

    it('says a customer already has this phone, then opens that customer', async () => {
        api.convertLead.mockRejectedValue(Object.assign(new Error('exists'), { customerId: 'cust-3' }));
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: 'Convert to Customer' }));

        await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining('cust-3')));
        expect(window.alert).toHaveBeenCalledWith('A customer with this phone already exists.');
    });

    it('returns to the leads list after deleting', async () => {
        api.deleteLead.mockResolvedValue(undefined);
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(api.deleteLead).toHaveBeenCalledWith('lead-1'));
        expect(push).toHaveBeenCalledWith('/crm/leads');
    });
});

describe('LeadDetailPage — linked contact and organization', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('shows the lead email and links the contact name', async () => {
        api.getLead.mockResolvedValue({
            ...lead,
            email: 'karim@shop.com',
            contact: { id: 'contact-9', name: 'Karim Uddin' },
        });
        render(<LeadDetailPage />);

        expect(await screen.findByText('karim@shop.com')).toBeInTheDocument();
        const contactLink = screen.getByRole('link', { name: 'Karim Uddin' });
        expect(contactLink).toHaveAttribute('href', '/crm/contacts/contact-9');
    });

    it('shows the organization name', async () => {
        // The lead's own name is different, so "Karim Traders" can only come from the organization.
        api.getLead.mockResolvedValue({
            ...lead,
            name: 'Shop enquiry',
            organization: { id: 'org-1', name: 'Karim Traders' },
        });
        render(<LeadDetailPage />);

        expect(await screen.findByText('Karim Traders')).toBeInTheDocument();
    });

    it('shows the lead email and no contact link when contact and organization are null', async () => {
        api.getLead.mockResolvedValue({
            ...lead,
            email: 'karim@shop.com',
            contact: null,
            organization: null,
        });
        render(<LeadDetailPage />);

        expect(await screen.findByText('karim@shop.com')).toBeInTheDocument();
        const links = screen.queryAllByRole('link');
        expect(links.some((link) => (link.getAttribute('href') ?? '').includes('/crm/contacts/'))).toBe(false);
    });
});

describe('LeadDetailPage — edit contact', () => {
    const rahima = {
        id: 'contact-9',
        name: 'Rahima Begum',
        company: 'Rahima Stores',
        mobile: '01911-222333',
        phone: null,
        email: 'rahima@stores.com',
        address: 'Dhanmondi, Dhaka',
        linkedin_url: null,
        website_url: null,
        assigned_to: null,
    };

    beforeEach(() => {
        jest.clearAllMocks();
        api.getLead.mockResolvedValue({
            ...lead,
            contact: { id: 'contact-7', name: 'Karim Uddin' },
        });
        api.updateLead.mockResolvedValue({ ...lead, contact: { id: 'contact-9', name: 'Rahima Begum' } });
        api.getContacts.mockResolvedValue({ items: [rahima], total: 1 });
    });

    it('loads the linked contact into the edit form', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));

        const box = fieldControl('Contact') as HTMLInputElement;
        expect(box.placeholder).toBe('Karim Uddin');
        expect(screen.getByText(/will be linked to contact/i)).toBeInTheDocument();
    });

    it('sends the picked contact_id and keeps the lead\'s own name', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));

        const box = fieldControl('Contact');
        fireEvent.focus(box);
        fireEvent.change(box, { target: { value: 'Rahima' } });
        fireEvent.click(await screen.findByText('Rahima Begum'));

        expect((screen.getByDisplayValue('Karim Traders') as HTMLInputElement).value).toBe('Karim Traders');
        expect(screen.getByRole('link', { name: 'Rahima Begum' })).toHaveAttribute('href', '/crm/contacts/contact-9');

        fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

        await waitFor(() => expect(api.updateLead).toHaveBeenCalled());
        const [, payload] = api.updateLead.mock.calls[0];
        expect(payload.contact_id).toBe('contact-9');
        expect(payload.name).toBe('Karim Traders');
    });

    it('sends an empty contact_id when the linked contact is cleared', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));
        fireEvent.click(screen.getByRole('button', { name: /remove/i }));
        fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

        await waitFor(() => expect(api.updateLead).toHaveBeenCalled());
        const [, payload] = api.updateLead.mock.calls[0];
        expect(payload.contact_id).toBe('');
    });

    it('does not send contact_id when the linked contact is left as it is', async () => {
        render(<LeadDetailPage />);

        fireEvent.click(await screen.findByRole('button', { name: /edit lead/i }));
        fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

        await waitFor(() => expect(api.updateLead).toHaveBeenCalled());
        const [, payload] = api.updateLead.mock.calls[0];
        expect(payload).not.toHaveProperty('contact_id');
    });
});
