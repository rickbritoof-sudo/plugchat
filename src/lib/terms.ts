// Termos e condições do Plugchat, em todos os idiomas do painel. O texto em inglês
// corresponde a TERMS.md. Se o conteúdo mudar, suba TERMS_VERSION e atualize TERMS.md:
// todo administrador aceita de novo na próxima abertura do painel.

import type { Locale } from "@/lib/i18n/locale"

export const TERMS_VERSION = "2026-12-05"

export type TermsSection = { title: string; body: string[] }

export type Terms = {
  /** Date of the current version, written out. */
  date: string
  /** Label before the date. */
  updated: string
  /** The most important points, in three lines, to read before accepting. */
  highlights: string[]
  sections: TermsSection[]
}

const es: Terms = {
  date: "5 de diciembre de 2026",
  updated: "Última actualización:",
  highlights: [
    "Es un sistema de uso interno de las clínicas Akane: no se vende ni se distribuye como producto.",
    "Tu instalación, tus cuentas y lo que envías quedan bajo tu responsabilidad.",
    "Plugchat no responde por baneos, bloqueos ni por el mal uso de la plataforma.",
  ],
  sections: [
    {
      title: "Qué es Plugchat",
      body: [
        "Plugchat es el sistema de atención y crecimiento de las clínicas Akane: responde comentarios y mensajes en Instagram, Facebook y WhatsApp, organiza contactos en un embudo, publica contenido y acompaña anuncios.",
        "Plugchat no es un servicio público. Es un programa que se instala y se ejecuta en la infraestructura de la clínica, con su propia base de datos y su propia app de Meta.",
      ],
    },
    {
      title: "Licencia del código",
      body: [
        "El código propio de Plugchat es de uso interno de Akane. Una parte del código todavía deriva del proyecto de origen, distribuido con la licencia MIT junto con la condición Commons Clause; mientras esos trechos existan, esa condición se aplica a ellos y la obligación de no vender se mantiene.",
        "La auditoría y el avance de la sustitución están documentados en el repositorio. Cada copia conserva el aviso de licencia y el NOTICE del proyecto.",
      ],
    },
    {
      title: "Tu instalación es tuya",
      body: [
        "La administradora crea la cuenta, elige dónde se instala y conecta las redes. Es la única responsable de esa instalación: de mantenerla segura, de las contraseñas, de los accesos que concede y de lo que se envía desde ella.",
        "Si se comparte el acceso con otras personas, lo que hagan también queda bajo esa responsabilidad.",
      ],
    },
    {
      title: "Sin garantías",
      body: [
        "Plugchat se entrega tal como está, sin garantías de ningún tipo: ni de que funcione sin errores, ni de que siga funcionando si Meta, Instagram, Vercel u otro proveedor cambian sus reglas o sus servicios, ni de que sirva para un fin en particular.",
      ],
    },
    {
      title: "Límite de responsabilidad",
      body: [
        "Ni Plugchat, ni Akane, ni quienes contribuyen al código se hacen responsables de ningún daño o pérdida que surja de usarlo o de no poder usarlo.",
        "Eso incluye, entre otros: suspensiones, bloqueos, restricciones o baneos de cuentas de Instagram, Facebook, Meta, TikTok u otras plataformas; límites o rechazos de la API; mensajes que no llegan o llegan de más; pérdida de datos, de seguidores, de ventas o de ingresos; y cualquier mal uso de la plataforma.",
      ],
    },
    {
      title: "Uso aceptable",
      body: [
        "El uso debe respetar las condiciones y políticas de cada plataforma conectada, en especial las Políticas de la Plataforma de Meta y las Normas comunitarias de Instagram, y las leyes del país.",
        "No se usa para enviar spam, mensajes que nadie pidió, engaños, contenido ilegal o cualquier cosa que moleste o ponga en riesgo a otras personas.",
      ],
    },
    {
      title: "Plataformas de terceros",
      body: [
        "Plugchat se conecta con servicios de terceros, como Instagram, Meta y Vercel, a través de sus APIs oficiales y con la app de desarrollador de la clínica. Esos servicios tienen sus propios términos, que también se aceptan al usarlos.",
        "Plugchat no está afiliado, respaldado ni patrocinado por Meta, Instagram, TikTok, Vercel ni ManyChat. Todas esas marcas pertenecen a sus dueños.",
      ],
    },
    {
      title: "Datos",
      body: [
        "Los datos de contactos, mensajes y cuentas se guardan solo en la base de datos de la instalación. Akane no los recibe, no los ve y no los guarda fuera de esa infraestructura.",
        "La administradora es responsable de tratar esos datos según las leyes de protección de datos aplicables y de atender los pedidos de las personas que quieran que se borren los suyos.",
      ],
    },
    {
      title: "Actualizaciones",
      body: [
        "Las actualizaciones automáticas son opcionales. Si se activan, la copia se actualiza con las versiones publicadas en el repositorio configurado. Cada versión puede cambiar, agregar o quitar funciones, y se puede desactivar cuando se quiera.",
      ],
    },
    {
      title: "Propiedad intelectual",
      body: [
        "El nombre, el símbolo, la paleta y los textos de Plugchat pertenecen a Akane. Los nombres y logos del proyecto de origen que aún aparezcan en dependencias o avisos pertenecen a sus dueños y no se usan para presentar esta instalación como oficial de ellos.",
      ],
    },
    {
      title: "Cambios en estos términos",
      body: [
        "Estos términos pueden cambiar con una versión nueva de Plugchat. Si cambian, el panel pide aceptarlos de nuevo antes de seguir.",
      ],
    },
    {
      title: "Aceptación",
      body: [
        "Al crear la cuenta de administrador o tocar «Acepto», se confirma que se leyeron estos términos, que se entienden y que se aceptan. Si no se está de acuerdo, no se instala ni se usa Plugchat.",
      ],
    },
  ],
}

const en: Terms = {
  date: "December 5, 2026",
  updated: "Last updated",
  highlights: [
    "It is an internal system for the Akane clinics: not sold or distributed as a product.",
    "Your installation, your accounts and what you send are your responsibility.",
    "Plugchat is not liable for bans, blocks or misuse of the platform.",
  ],
  sections: [
    {
      title: "What Plugchat is",
      body: [
        "Plugchat is the service and growth system for the Akane clinics: it answers comments and messages on Instagram, Facebook and WhatsApp, organizes contacts in a pipeline, publishes content and tracks ads.",
        "Plugchat is not a public service. It is a program installed and run on the clinic's own infrastructure, with its own database and its own Meta app.",
      ],
    },
    {
      title: "Code license",
      body: [
        "Plugchat's own code is for Akane's internal use. Part of the code still derives from the upstream project, distributed under the MIT license together with the Commons Clause condition; while those parts remain, that condition applies to them and the no-sale obligation holds.",
        "The audit and the replacement progress are documented in the repository. Every copy keeps the license notice and the project NOTICE.",
      ],
    },
    {
      title: "Your installation is yours",
      body: [
        "The administrator creates the account, chooses where it is installed and connects the social accounts. She is solely responsible for that installation: for keeping it secure, for its passwords, for the access granted and for everything sent from it.",
        "If access is shared with other people, what they do is also her responsibility.",
      ],
    },
    {
      title: "No warranty",
      body: [
        "Plugchat is provided as is, without warranties of any kind: not that it works without errors, not that it keeps working if Meta, Instagram, Vercel or any other provider changes its rules or services, and not that it is fit for any particular purpose.",
      ],
    },
    {
      title: "Limitation of liability",
      body: [
        "Neither Plugchat, nor Akane, nor the people who contribute to its code are liable for any damage or loss arising from using it or from being unable to use it.",
        "That includes, among others: suspensions, blocks, restrictions or bans of Instagram, Facebook, Meta, TikTok or other accounts; API limits or rejections; messages that are not delivered or are delivered more than once; loss of data, followers, sales or revenue; and any misuse of the platform.",
      ],
    },
    {
      title: "Acceptable use",
      body: [
        "Use must respect the terms and policies of every connected platform, especially the Meta Platform Terms and Developer Policies and the Instagram Community Guidelines, and the laws of the country.",
        "It must not be used to send spam, unsolicited messages, scams, illegal content or anything that harms or endangers other people.",
      ],
    },
    {
      title: "Third-party platforms",
      body: [
        "Plugchat connects to third-party services, such as Instagram, Meta and Vercel, through their official APIs and the clinic's own developer app. Those services have their own terms, which are also accepted by using them.",
        "Plugchat is not affiliated with, endorsed by or sponsored by Meta, Instagram, TikTok, Vercel or ManyChat. All those trademarks belong to their owners.",
      ],
    },
    {
      title: "Data",
      body: [
        "Contacts, messages and account data are stored only in the installation's database. Akane does not receive, see or store them outside that infrastructure.",
        "The administrator is responsible for handling that data under the applicable data protection laws, and for answering requests from people who want their data deleted.",
      ],
    },
    {
      title: "Updates",
      body: [
        "Automatic updates are optional. If turned on, the copy updates itself with versions published in the configured repository. Each version may change, add or remove features, and it can be turned off at any time.",
      ],
    },
    {
      title: "Intellectual property",
      body: [
        "The Plugchat name, symbol, palette and texts belong to Akane. The names and logos of the upstream project that still appear in dependencies or notices belong to their owners and are not used to present this installation as official to them.",
      ],
    },
    {
      title: "Changes to these terms",
      body: [
        "These terms may change with a new version of Plugchat. If they do, the dashboard asks for them to be accepted again before use continues.",
      ],
    },
    {
      title: "Acceptance",
      body: [
        "By creating the administrator account or clicking \"I accept\", you confirm that you have read, understood and accepted these terms. If you do not agree, do not install or use Plugchat.",
      ],
    },
  ],
}

const pt: Terms = {
  date: "5 de dezembro de 2026",
  updated: "Última atualização:",
  highlights: [
    "É um sistema de uso interno das clínicas Akane: não é vendido nem distribuído como produto.",
    "Sua instalação, suas contas e o que você envia são de sua responsabilidade.",
    "O Plugchat não se responsabiliza por banimentos, bloqueios nem pelo mau uso da plataforma.",
  ],
  sections: [
    {
      title: "O que é o Plugchat",
      body: [
        "O Plugchat é o sistema de atendimento e crescimento das clínicas Akane: responde comentários e mensagens no Instagram, Facebook e WhatsApp, organiza contatos em um funil, publica conteúdo e acompanha anúncios.",
        "O Plugchat não é um serviço público. É um programa instalado e executado na infraestrutura da clínica, com o próprio banco de dados e o próprio app da Meta.",
      ],
    },
    {
      title: "Licença do código",
      body: [
        "O código próprio do Plugchat é de uso interno da Akane. Uma parte do código ainda deriva do projeto de origem, distribuído com a licença MIT junto com a condição Commons Clause; enquanto esses trechos existirem, essa condição se aplica a eles e a obrigação de não venda se mantém.",
        "A auditoria e o andamento da substituição estão documentados no repositório. Cada cópia conserva o aviso de licença e o NOTICE do projeto.",
      ],
    },
    {
      title: "Sua instalação é sua",
      body: [
        "A administradora cria a conta, escolhe onde o sistema é instalado e conecta as redes. É a única responsável por essa instalação: por mantê-la segura, pelas senhas, pelos acessos que concede e pelo que é enviado a partir dela.",
        "Se o acesso for compartilhado com outras pessoas, o que elas fizerem também é de responsabilidade dela.",
      ],
    },
    {
      title: "Sem garantias",
      body: [
        "O Plugchat é fornecido no estado em que se encontra, sem garantias de nenhum tipo: nem de que funcione sem erros, nem de que continue funcionando se a Meta, o Instagram, a Vercel ou outro provedor mudarem suas regras ou seus serviços, nem de que sirva para um fim específico.",
      ],
    },
    {
      title: "Limite de responsabilidade",
      body: [
        "Nem o Plugchat, nem a Akane, nem quem contribui para o código se responsabilizam por qualquer dano ou perda decorrente de usá-lo ou de não poder usá-lo.",
        "Isso inclui, entre outros: suspensões, bloqueios, restrições ou banimentos de contas do Instagram, Facebook, Meta, TikTok ou de outras plataformas; limites ou recusas da API; mensagens que não chegam ou que chegam em duplicidade; perda de dados, de seguidores, de vendas ou de receita; e qualquer mau uso da plataforma.",
      ],
    },
    {
      title: "Uso aceitável",
      body: [
        "O uso deve respeitar as condições e políticas de cada plataforma conectada, em especial as Políticas da Plataforma da Meta e as Diretrizes da Comunidade do Instagram, e as leis do país.",
        "Não se usa o sistema para enviar spam, mensagens que ninguém pediu, golpes, conteúdo ilegal ou qualquer coisa que incomode ou ponha outras pessoas em risco.",
      ],
    },
    {
      title: "Plataformas de terceiros",
      body: [
        "O Plugchat se conecta a serviços de terceiros, como o Instagram, a Meta e a Vercel, por meio de suas APIs oficiais e com o app de desenvolvedor da clínica. Esses serviços têm seus próprios termos, que também são aceitos ao usá-los.",
        "O Plugchat não é afiliado, endossado nem patrocinado pela Meta, pelo Instagram, pelo TikTok, pela Vercel nem pelo ManyChat. Todas essas marcas pertencem aos seus donos.",
      ],
    },
    {
      title: "Dados",
      body: [
        "Os dados de contatos, mensagens e contas ficam guardados apenas no banco de dados da instalação. A Akane não os recebe, não os vê e não os guarda fora dessa infraestrutura.",
        "A administradora é responsável por tratar esses dados conforme as leis de proteção de dados aplicáveis e por atender aos pedidos das pessoas que queiram que os seus sejam apagados.",
      ],
    },
    {
      title: "Atualizações",
      body: [
        "As atualizações automáticas são opcionais. Se ativadas, a cópia se atualiza com as versões publicadas no repositório configurado. Cada versão pode mudar, acrescentar ou remover funções, e o recurso pode ser desativado quando se quiser.",
      ],
    },
    {
      title: "Propriedade intelectual",
      body: [
        "O nome, o símbolo, a paleta e os textos do Plugchat pertencem à Akane. Os nomes e logotipos do projeto de origem que ainda apareçam em dependências ou avisos pertencem aos seus donos e não são usados para apresentar esta instalação como oficial deles.",
      ],
    },
    {
      title: "Mudanças nestes termos",
      body: [
        "Estes termos podem mudar com uma versão nova do Plugchat. Se mudarem, o painel pede que sejam aceitos de novo antes de continuar.",
      ],
    },
    {
      title: "Aceitação",
      body: [
        "Ao criar a conta de administrador ou clicar em «Aceito», você confirma que leu estes termos, que os entende e que os aceita. Se não concordar, não instale nem use o Plugchat.",
      ],
    },
  ],
}

export const TERMS: Record<Locale, Terms> = { es, en, pt }
