// @ts-ignore -- Jest corre en Node; el tsconfig Web no declara tipos Node.
import fs from 'node:fs';
import { QR_CYCLE_MS, qrTimeRemaining } from '../modules/terminal/TerminalQrCode';


describe(
  'Cambio #1 - pulido final Terminal QR',
  () => {
    const terminal =
      fs.readFileSync(
        'src/modules/terminal/TerminalAttendance.tsx',
        'utf8'
      );

    const selector =
      fs.readFileSync(
        'src/modules/terminal/AdminDestination.tsx',
        'utf8'
      );

    const theme =
      fs.readFileSync(
        'src/modules/terminal/terminalTheme.ts',
        'utf8'
      );

    const css =
      fs.readFileSync(
        'src/modules/terminal/terminalExperience.css',
        'utf8'
      );

    test('QR respeta el máximo de 20 segundos y no amplía la vigencia del servidor', () => {
      expect(QR_CYCLE_MS).toBe(20_000);
      expect(qrTimeRemaining(21_000, 0)).toBe(20_000);
      expect(qrTimeRemaining(7_000, 0)).toBe(7_000);
      expect(qrTimeRemaining(0, 1)).toBe(0);
    });

    test(
      'selector tiene modo claro y oscuro',
      () => {
        expect(
          selector
        ).toContain(
          'useTerminalTheme'
        );

        expect(
          selector
        ).toContain(
          'Modo claro'
        );

        expect(
          selector
        ).toContain(
          'Modo oscuro'
        );
      }
    );

    test(
      'terminal tiene modo claro y oscuro',
      () => {
        expect(
          terminal
        ).toContain(
          'useTerminalTheme'
        );

        expect(
          terminal
        ).toContain(
          'Modo claro'
        );

        expect(
          terminal
        ).toContain(
          'Modo oscuro'
        );
      }
    );

    test(
      'preferencia visual es persistente y respeta sistema',
      () => {
        expect(
          theme
        ).toContain(
          'smarth-terminal-theme'
        );

        expect(
          theme
        ).toContain(
          'prefers-color-scheme: dark'
        );
      }
    );

    test(
      'dark mode mantiene QR blanco y estilos armonizados',
      () => {
        expect(
          css
        ).toContain(
          '.terminal-theme-dark'
        );

        expect(
          css
        ).toContain(
          '.terminal-theme-toggle'
        );

        expect(
          css
        ).toContain(
          '.terminal-theme-dark .terminal-qr-frame'
        );
      }
    );
  }
);
