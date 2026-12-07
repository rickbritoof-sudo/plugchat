// Termos e condições do Plugchat, em todos os idiomas do painel. O texto em inglês
// corresponde a TERMS.md. Se o conteúdo mudar, suba TERMS_VERSION e atualize TERMS.md:
// todo administrador aceita de novo na próxima abertura do painel.

import type { Locale } from "@/lib/i18n/locale"

export const TERMS_VERSION = "2026-12-07"

export type TermsSection = { title: string; body: string[] }

export type Terms = {
  /** Date of the current version, written out. */
  date: string
  /** Label before the date. */
  updated: string
  sections: TermsSection[]
}

const es: Terms = {
  date: "7 de diciembre de 2026",
  updated: "Última actualización:",
  sections: [
    {
      title: "Qué es Plugchat",
      body: [
        "Plugchat es una plataforma para gestionar el atendimiento y las ventas en redes sociales: responde comentarios y mensajes, organiza contactos en un embudo, publica contenido y acompaña anuncios en Instagram, Facebook, WhatsApp y Threads.",
        "Cada instalación funciona con su propia base de datos y su propia app de Meta. Plugchat no está afiliado a Meta, Instagram, Facebook, WhatsApp ni Threads.",
      ],
    },
    {
      title: "Licencia del código",
      body: [
        "El código de Plugchat se distribuye con la licencia del archivo LICENSE del repositorio: MIT junto con la condición Commons Clause. Cada copia conserva el aviso de licencia y el NOTICE del proyecto.",
      ],
    },
    {
      title: "Responsabilidad del administrador",
      body: [
        "Quien administra la instalación crea la cuenta, conecta las redes y decide qué se envía. Es responsable de mantenerla segura, de las contraseñas, de los accesos que concede y de lo que se envía desde ella.",
      ],
    },
    {
      title: "Sin garantías y límite de responsabilidad",
      body: [
        "Plugchat se entrega tal como está, sin garantías de ningún tipo. No se garantiza que funcione sin errores ni que siga funcionando si Meta, Instagram u otro proveedor cambian sus reglas o sus servicios.",
        "El titular del proyecto y quienes contribuyen al código no se hacen responsables de daños o pérdidas que surjan de usarlo o de no poder usarlo, incluidos bloqueos o suspensiones de cuentas, límites de la API, mensajes que no llegan y pérdida de datos o ingresos.",
      ],
    },
    {
      title: "Uso aceptable",
      body: [
        "El uso debe respetar las condiciones y políticas de cada plataforma conectada y las leyes del país. No se usa para enviar spam, mensajes que nadie pidió, engaños o contenido ilegal.",
      ],
    },
    {
      title: "Datos",
      body: [
        "Los datos de contactos, mensajes y cuentas se guardan solo en la base de datos de la instalación. Quien administra es responsable de tratarlos según las leyes de protección de datos aplicables.",
      ],
    },
    {
      title: "Actualizaciones",
      body: [
        "Las actualizaciones se aplican manualmente. El programa no se actualiza solo ni consulta un repositorio externo. Cada versión puede cambiar, agregar o quitar funciones.",
      ],
    },
    {
      title: "Cambios y aceptación",
      body: [
        "Estos términos pueden cambiar con una versión nueva de Plugchat. Si cambian, el panel pide aceptarlos de nuevo antes de continuar.",
        "Al crear la cuenta de administrador o tocar «Acepto», se confirma que se leyeron estos términos, que se entienden y que se aceptan. Si no se está de acuerdo, no se instala ni se usa Plugchat.",
      ],
    },
  ],
}

const en: Terms = {
  date: "December 7, 2026",
  updated: "Last updated",
  sections: [
    {
      title: "What Plugchat is",
      body: [
        "Plugchat is a platform for managing customer service and sales on social media: it answers comments and messages, organizes contacts in a pipeline, publishes content and tracks ads on Instagram, Facebook, WhatsApp and Threads.",
        "Each installation runs on its own database and its own Meta app. Plugchat is not affiliated with Meta, Instagram, Facebook, WhatsApp or Threads.",
      ],
    },
    {
      title: "Code license",
      body: [
        "Plugchat's code is distributed under the license in the repository's LICENSE file: MIT together with the Commons Clause condition. Every copy keeps the license notice and the project NOTICE.",
      ],
    },
    {
      title: "Administrator responsibility",
      body: [
        "Whoever administers the installation creates the account, connects the social networks and decides what is sent. They are responsible for keeping it secure, for its passwords, for the access granted and for everything sent from it.",
      ],
    },
    {
      title: "No warranty and limitation of liability",
      body: [
        "Plugchat is provided as is, without warranties of any kind. There is no guarantee that it works without errors or that it keeps working if Meta, Instagram or any other provider changes its rules or services.",
        "The project owner and the people who contribute to the code are not liable for any damage or loss arising from using it or from being unable to use it, including account blocks or suspensions, API limits, messages that are not delivered, and loss of data or revenue.",
      ],
    },
    {
      title: "Acceptable use",
      body: [
        "Use must respect the terms and policies of every connected platform and the laws of the country. It must not be used to send spam, unsolicited messages, scams or illegal content.",
      ],
    },
    {
      title: "Data",
      body: [
        "Contacts, messages and account data are stored only in the installation's database. The administrator is responsible for handling that data under the applicable data protection laws.",
      ],
    },
    {
      title: "Updates",
      body: [
        "Updates are applied manually. The program does not update itself or query an external repository. Each version may change, add or remove features.",
      ],
    },
    {
      title: "Changes and acceptance",
      body: [
        "These terms may change with a new version of Plugchat. If they do, the dashboard asks for them to be accepted again before use continues.",
        "By creating the administrator account or clicking \"I accept\", you confirm that you have read, understood and accepted these terms. If you do not agree, do not install or use Plugchat.",
      ],
    },
  ],
}

const pt: Terms = {
  date: "7 de dezembro de 2026",
  updated: "Última atualização:",
  sections: [
    {
      title: "O que é o Plugchat",
      body: [
        "O Plugchat é uma plataforma para gerenciar o atendimento e as vendas nas redes sociais: responde comentários e mensagens, organiza contatos em um funil, publica conteúdo e acompanha anúncios no Instagram, Facebook, WhatsApp e Threads.",
        "Cada instalação funciona com o próprio banco de dados e o próprio app da Meta. O Plugchat não é afiliado à Meta, ao Instagram, ao Facebook, ao WhatsApp nem ao Threads.",
      ],
    },
    {
      title: "Licença do código",
      body: [
        "O código do Plugchat é distribuído com a licença do arquivo LICENSE do repositório: MIT junto com a condição Commons Clause. Cada cópia conserva o aviso de licença e o NOTICE do projeto.",
      ],
    },
    {
      title: "Responsabilidade do administrador",
      body: [
        "Quem administra a instalação cria a conta, conecta as redes e decide o que é enviado. É responsável por mantê-la segura, pelas senhas, pelos acessos que concede e pelo que é enviado a partir dela.",
      ],
    },
    {
      title: "Sem garantias e limite de responsabilidade",
      body: [
        "O Plugchat é fornecido no estado em que se encontra, sem garantias de nenhum tipo. Não há garantia de que funcione sem erros nem de que continue funcionando se a Meta, o Instagram ou outro provedor mudarem suas regras ou seus serviços.",
        "O titular do projeto e quem contribui para o código não se responsabilizam por danos ou perdas decorrentes de usá-lo ou de não poder usá-lo, incluindo bloqueios ou suspensões de contas, limites da API, mensagens que não chegam e perda de dados ou de receita.",
      ],
    },
    {
      title: "Uso aceitável",
      body: [
        "O uso deve respeitar as condições e políticas de cada plataforma conectada e as leis do país. Não se usa o sistema para enviar spam, mensagens que ninguém pediu, golpes ou conteúdo ilegal.",
      ],
    },
    {
      title: "Dados",
      body: [
        "Os dados de contatos, mensagens e contas ficam guardados apenas no banco de dados da instalação. Quem administra é responsável por tratá-los conforme as leis de proteção de dados aplicáveis.",
      ],
    },
    {
      title: "Atualizações",
      body: [
        "As atualizações são aplicadas manualmente. O programa não se atualiza sozinho nem consulta um repositório externo. Cada versão pode mudar, acrescentar ou remover funções.",
      ],
    },
    {
      title: "Mudanças e aceitação",
      body: [
        "Estes termos podem mudar com uma versão nova do Plugchat. Se mudarem, o painel pede que sejam aceitos de novo antes de continuar.",
        "Ao criar a conta de administrador ou clicar em «Aceito», você confirma que leu estes termos, que os entende e que os aceita. Se não concordar, não instale nem use o Plugchat.",
      ],
    },
  ],
}

export const TERMS: Record<Locale, Terms> = { es, en, pt }
