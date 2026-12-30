import { Injectable } from '@nestjs/common';
import guide from './guide.json' with { type: 'json' };
import vietnameseGuide from './guide.vi.json' with { type: 'json' };

@Injectable()
export class DocsService {
  getGuide(language?: string): typeof guide {
    return language === 'vi' ? vietnameseGuide : guide;
  }
}
