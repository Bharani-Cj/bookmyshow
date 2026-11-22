import type { ContactDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import { ContactInputSchema } from '@/domain/schemas';
import { ContactRepository } from '../repositories/DirectoryRepository';
import type { SettingsService } from './SettingsService';
import { ValidationError } from './errors';

/** WhatsApp recipients. */
export class ContactService {
  constructor(
    private readonly contacts: ContactRepository,
    private readonly settings: SettingsService,
  ) {}

  async list(): Promise<ContactDTO[]> {
    return (await this.contacts.list()).map(ContactRepository.toDTO);
  }

  async create(input: unknown): Promise<ContactDTO> {
    const v = ContactInputSchema.parse(input);
    const { defaultCountryCode } = await this.settings.get();
    const phone = Phone.normalize(v.phone, defaultCountryCode);
    if (!phone) throw new ValidationError({ phone: 'Not a valid phone number' });
    if (await this.contacts.findByPhone(phone)) throw new ValidationError({ phone: 'That number is already added' });
    return ContactRepository.toDTO(await this.contacts.create({ name: v.name, phone, isDefault: v.isDefault }));
  }

  async update(id: string, input: unknown): Promise<ContactDTO> {
    const v = ContactInputSchema.partial().parse(input);
    const data: { name?: string; phone?: string; isDefault?: boolean } = {};
    if (v.name !== undefined) data.name = v.name;
    if (v.isDefault !== undefined) data.isDefault = v.isDefault;
    if (v.phone !== undefined) {
      const { defaultCountryCode } = await this.settings.get();
      const phone = Phone.normalize(v.phone, defaultCountryCode);
      if (!phone) throw new ValidationError({ phone: 'Not a valid phone number' });
      data.phone = phone;
    }
    return ContactRepository.toDTO(await this.contacts.update(id, data));
  }

  async remove(id: string): Promise<void> {
    await this.contacts.delete(id);
  }
}
