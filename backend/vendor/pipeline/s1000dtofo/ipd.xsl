<?xml version="1.0" encoding="UTF-8"?>
<!-- ********************************************************************
     S1000D to XSL-FO: Illustrated Parts Data (IPD) Module
     
     Contains templates for processing S1000D IPD data modules
     (Illustrated Parts Catalog).
     ******************************************************************** -->

<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"
  xmlns:fo="http://www.w3.org/1999/XSL/Format"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:xlink="http://www.w3.org/1999/xlink">

  <!-- ==================================================================== -->
  <!--                    IPD ATTRIBUTE SETS                                 -->
  <!-- ==================================================================== -->
  <xsl:attribute-set name="ipd-table">
    <xsl:attribute name="table-layout">fixed</xsl:attribute>
    <xsl:attribute name="width">100%</xsl:attribute>
    <xsl:attribute name="border-collapse">collapse</xsl:attribute>
    <xsl:attribute name="border">0.5pt solid black</xsl:attribute>
  </xsl:attribute-set>

  <xsl:attribute-set name="ipd-header-cell">
    <xsl:attribute name="border">0.5pt solid black</xsl:attribute>
    <xsl:attribute name="padding">2pt 4pt</xsl:attribute>
    <xsl:attribute name="background-color">#E8E8E8</xsl:attribute>
    <xsl:attribute name="font-weight">bold</xsl:attribute>
    <xsl:attribute name="text-align">center</xsl:attribute>
    <xsl:attribute name="font-size">8pt</xsl:attribute>
  </xsl:attribute-set>

  <xsl:attribute-set name="ipd-cell">
    <xsl:attribute name="border">0.5pt solid black</xsl:attribute>
    <xsl:attribute name="padding">2pt 4pt</xsl:attribute>
    <xsl:attribute name="font-size">8pt</xsl:attribute>
  </xsl:attribute-set>

  <xsl:attribute-set name="ipd-cell-center">
    <xsl:attribute name="border">0.5pt solid black</xsl:attribute>
    <xsl:attribute name="padding">2pt 4pt</xsl:attribute>
    <xsl:attribute name="text-align">center</xsl:attribute>
    <xsl:attribute name="font-size">8pt</xsl:attribute>
  </xsl:attribute-set>

  <!-- ==================================================================== -->
  <!--                    IPD DMODULE TEMPLATE                               -->
  <!-- ==================================================================== -->
  <xsl:template match="dmodule[contains(@xsi:noNamespaceSchemaLocation, 'ipd.xsd')]">
    <fo:page-sequence master-reference="body">
      <!-- An IPC data module is always one, whole page-sequence — there is no
           mid-module "first" to distinguish, unlike pagesetup.xsl's shared
           page-sequence template. See $page.numbering in s1000dtofo.xsl. -->
      <xsl:attribute name="initial-page-number">
        <xsl:choose>
          <xsl:when test="$page.numbering = 'continuous'">auto</xsl:when>
          <xsl:otherwise>1</xsl:otherwise>
        </xsl:choose>
      </xsl:attribute>
      <!-- Header -->
      <fo:static-content flow-name="xsl-region-before-odd">
        <xsl:call-template name="header-odd"/>
      </fo:static-content>
      <fo:static-content flow-name="xsl-region-before-even">
        <xsl:call-template name="header-even"/>
      </fo:static-content>
      
      <!-- Footer -->
      <fo:static-content flow-name="xsl-region-after-odd">
        <xsl:call-template name="footer-odd"/>
      </fo:static-content>
      <fo:static-content flow-name="xsl-region-after-even">
        <xsl:call-template name="footer-even"/>
      </fo:static-content>
      
      <!-- Body content -->
      <fo:flow flow-name="xsl-region-body" font-family="{$font-stack}" font-size="{$font-size}" text-align="{$body.text.align}">
        <xsl:call-template name="generate-markers"/>
        <fo:block id="content-start-{generate-id()}" padding-bottom="{$dm.end.padding}">
          <!-- Title block -->
          <xsl:apply-templates select="identAndStatusSection/dmAddress/dmAddressItems/dmTitle"/>
          
          <!-- Table of contents -->
          <xsl:call-template name="ipd-toc"/>
          
          <!-- List of figures -->
          <xsl:call-template name="ipd-lof"/>
          
          <!-- Illustrated Parts Catalog content -->
          <xsl:apply-templates select="content/illustratedPartsCatalog"/>
        </fo:block>
        <fo:block>
          <xsl:call-template name="end-of-datamodule-marker"/>
        </fo:block>
      </fo:flow>
    </fo:page-sequence>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    IPD TABLE OF CONTENTS                              -->
  <!-- AGASTYA (approved vendor exception no. 4, Phase 18): the ids ipd-toc / ipd-lof / ipd-parts-list were the SAME in every illustrated parts
       data module, so a publication with two or more of them was refused by FOP (duplicate id) and their contents links pointed at the first.
       Each id now carries its own data module (generate-id of the enclosing dmodule); every reference uses the same expression. Nothing else changed. -->
  <!-- ==================================================================== -->
  <xsl:template name="ipd-toc">
    <fo:block break-after="page" id="ipd-toc-{generate-id(ancestor-or-self::dmodule[1])}">
      <fo:block xsl:use-attribute-sets="sidehead1">Table of Contents</fo:block>
      <fo:block start-indent="10mm" space-before="10pt">
        <!-- List of Figures entry -->
        <xsl:if test=".//figure">
          <fo:block text-align-last="justify" space-before="4pt">
            <fo:basic-link internal-destination="ipd-lof-{generate-id(ancestor-or-self::dmodule[1])}" color="{$color-link}">
              List of Figures
            </fo:basic-link>
            <fo:leader leader-pattern="dots"/>
            <fo:page-number-citation ref-id="ipd-lof-{generate-id(ancestor-or-self::dmodule[1])}"/>
          </fo:block>
        </xsl:if>
        <!-- Illustrated Parts List entry -->
        <fo:block text-align-last="justify" space-before="4pt">
          <fo:basic-link internal-destination="ipd-parts-list-{generate-id(ancestor-or-self::dmodule[1])}" color="{$color-link}">
            Illustrated Parts List
          </fo:basic-link>
          <fo:leader leader-pattern="dots"/>
          <fo:page-number-citation ref-id="ipd-parts-list-{generate-id(ancestor-or-self::dmodule[1])}"/>
        </fo:block>
      </fo:block>
    </fo:block>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    IPD LIST OF FIGURES                                -->
  <!-- ==================================================================== -->
  <xsl:template name="ipd-lof">
    <xsl:if test=".//figure">
      <fo:block break-after="page" id="ipd-lof-{generate-id(ancestor-or-self::dmodule[1])}">
        <fo:block xsl:use-attribute-sets="sidehead1">List of Figures</fo:block>
        <fo:block start-indent="10mm" space-before="10pt">
          <xsl:for-each select=".//figure">
            <fo:block text-align-last="justify" space-before="4pt">
              <fo:basic-link internal-destination="ipd-fig-{generate-id()}" color="{$color-link}">
                <xsl:text>Figure </xsl:text>
                <xsl:number count="figure" level="any" from="illustratedPartsCatalog"/>
                <xsl:text> - </xsl:text>
                <xsl:value-of select="title"/>
              </fo:basic-link>
              <fo:leader leader-pattern="dots"/>
              <fo:page-number-citation ref-id="ipd-fig-{generate-id()}"/>
            </fo:block>
          </xsl:for-each>
        </fo:block>
      </fo:block>
    </xsl:if>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    ILLUSTRATED PARTS CATALOG                          -->
  <!-- ==================================================================== -->
  <!--
    AGASTYA (approved vendor exception, 2026-12-04, owner's request): every figure is followed by ITS OWN parts table, instead of all
    figures first and one table of everything on a page of its own. A row belongs to the figure its @figureNumber counts to (the first figure
    is 1); a catalogue with one figure gives it every row. Rows that name no figure here are listed after the figures. The figure's title and the
    column headings are the table's header, so they repeat on every continuation page.
  -->
  <xsl:template match="illustratedPartsCatalog">
    <fo:block id="ipd-parts-list-{generate-id(ancestor-or-self::dmodule[1])}">
      <xsl:variable name="figure.count" select="count(figure)"/>
      <xsl:for-each select="figure">
        <xsl:variable name="figure.position" select="position()"/>
        <xsl:apply-templates select="."/>
        <xsl:variable name="own.rows" select="../catalogSeqNumber[$figure.count = 1 or number(@figureNumber) = $figure.position]"/>
        <xsl:if test="$own.rows">
          <xsl:call-template name="ipd-parts-table">
            <xsl:with-param name="rows" select="$own.rows"/>
            <xsl:with-param name="caption">
              <xsl:text>Parts of Figure </xsl:text>
              <xsl:number count="figure" level="any" from="illustratedPartsCatalog"/>
              <xsl:text> - </xsl:text>
              <xsl:value-of select="title"/>
            </xsl:with-param>
          </xsl:call-template>
        </xsl:if>
      </xsl:for-each>
      <xsl:variable name="other.rows" select="catalogSeqNumber[not($figure.count = 1) and not(number(@figureNumber) &gt;= 1 and number(@figureNumber) &lt;= $figure.count and floor(number(@figureNumber)) = number(@figureNumber))]"/>
      <xsl:if test="$other.rows or $figure.count = 0">
        <fo:block>
          <xsl:if test="$figure.count &gt; 0">
            <xsl:attribute name="break-before">page</xsl:attribute>
          </xsl:if>
          <fo:block xsl:use-attribute-sets="sidehead1" keep-with-next="always">
            <xsl:text>Illustrated Parts List</xsl:text>
          </fo:block>
          <xsl:call-template name="ipd-parts-table">
            <xsl:with-param name="rows" select="$other.rows"/>
          </xsl:call-template>
        </fo:block>
      </xsl:if>
    </fo:block>
  </xsl:template>

  <xsl:template name="ipd-parts-table">
    <xsl:param name="rows"/>
    <xsl:param name="caption"/>
    <fo:block space-before="10pt">
      <fo:table xsl:use-attribute-sets="ipd-table">
        <!-- Column definitions -->
        <fo:table-column column-width="4.5%"/>   <!-- Fig -->
        <fo:table-column column-width="4.5%"/>   <!-- Fig Var. -->
        <fo:table-column column-width="7%"/>   <!-- Item -->
        <fo:table-column column-width="8%"/>   <!-- Units per assembly / Unit of issue -->
        <fo:table-column column-width="8%"/>   <!-- NCAGE -->
        <fo:table-column column-width="16%"/>  <!-- Part No. / NATO stock No. -->
        <fo:table-column column-width="3.5%" number-columns-repeated="5"/>   <!-- Indenture: one column per level -->
        <fo:table-column column-width="22.5%"/> <!-- Nomenclature -->
        <fo:table-column column-width="7%"/>   <!-- Model Version -->
        <fo:table-column column-width="5%"/>   <!-- ICY -->
        <fo:table-header>
          <xsl:if test="$caption != ''">
            <fo:table-row keep-with-next="always">
              <fo:table-cell xsl:use-attribute-sets="ipd-header-cell" number-columns-spanned="14">
                <fo:block><xsl:value-of select="$caption"/></fo:block>
              </fo:table-cell>
            </fo:table-row>
          </xsl:if>
          <fo:table-row keep-with-next="always">
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Fig</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Fig Var.</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Item</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Units per assembly/ Unit of issue</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>NCAGE</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Part No.</fo:block><fo:block>NATO stock No.</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell" number-columns-spanned="5" display-align="center"><fo:block>Indenture</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Nomenclature</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>Model Version</fo:block></fo:table-cell>
            <fo:table-cell xsl:use-attribute-sets="ipd-header-cell"><fo:block>ICY</fo:block></fo:table-cell>
          </fo:table-row>
        </fo:table-header>
        <fo:table-body>
          <xsl:choose>
            <xsl:when test="$rows/itemSeqNumber">
              <xsl:apply-templates select="$rows" mode="ipd-table"/>
            </xsl:when>
            <xsl:otherwise>
              <fo:table-row>
                <fo:table-cell xsl:use-attribute-sets="ipd-cell-center" number-columns-spanned="14"><fo:block>No parts listed.</fo:block></fo:table-cell>
              </fo:table-row>
            </xsl:otherwise>
          </xsl:choose>
        </fo:table-body>
      </fo:table>
    </fo:block>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    IPD FIGURE                                         -->
  <!-- ==================================================================== -->
  <xsl:template match="illustratedPartsCatalog/figure">
    <fo:block id="ipd-fig-{generate-id()}" break-before="page" keep-together.within-page="always">
      <!-- The id every other figure carries (figures.xsl), which the publication-level List of illustrations links to. Without it that
           link had nowhere to land for a parts-catalogue figure and silently fell back to the top of the document. -->
      <fo:block font-size="0pt" line-height="0pt"><xsl:call-template name="unique-id-attr"/></fo:block>
      <!-- Figure title -->
      <fo:block xsl:use-attribute-sets="centerhead2" space-after="10pt">
        <xsl:text>Figure </xsl:text>
        <xsl:number count="figure" level="any" from="illustratedPartsCatalog"/>
        <xsl:text> - </xsl:text>
        <xsl:value-of select="title"/>
      </fo:block>
      
      <!-- Process graphics -->
      <xsl:apply-templates select="graphic"/>
    </fo:block>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    CATALOG SEQUENCE NUMBER                            -->
  <!-- ==================================================================== -->
  <xsl:template match="catalogSeqNumber" mode="ipd-table">
    <xsl:variable name="fig-num" select="@figureNumber"/>
    <xsl:variable name="item-num" select="@item"/>
    <xsl:variable name="indenture" select="@indenture"/>
    
    <xsl:for-each select="itemSeqNumber">
      <fo:table-row keep-together.within-page="always">
        <!-- Fig, Fig Var., Item and Units per assembly -->
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center">
          <fo:block>
            <xsl:choose>
              <xsl:when test="string(number($fig-num)) != 'NaN'"><xsl:value-of select="number($fig-num)"/></xsl:when>
              <xsl:otherwise><xsl:value-of select="$fig-num"/></xsl:otherwise>
            </xsl:choose>
          </fo:block>
        </fo:table-cell>
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center"><fo:block><xsl:value-of select="../@figureNumberVariant"/></fo:block></fo:table-cell>
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center"><fo:block><xsl:value-of select="$item-num"/></fo:block></fo:table-cell>
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center"><fo:block><xsl:value-of select="quantityPerNextHigherAssy"/></fo:block></fo:table-cell>

        <!-- NCAGE column -->
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center">
          <fo:block font-family="{$monospace-stack}">
            <xsl:value-of select="partRef/@manufacturerCodeValue"/>
          </fo:block>
        </fo:table-cell>

        <!-- PART NUMBER column -->
        <fo:table-cell xsl:use-attribute-sets="ipd-cell">
          <fo:block font-family="{$monospace-stack}">
            <xsl:value-of select="partRef/@partNumberValue"/>
          </fo:block>
          <!-- Show generic part data if present -->
          <xsl:if test="genericPartDataGroup/genericPartData[not(@genericPartDataName = 'Model Version' or @genericPartDataName = 'ICY')]">
            <fo:block font-size="7pt" font-style="italic" color="#666666">
              <xsl:value-of select="genericPartDataGroup/genericPartData[not(@genericPartDataName = 'Model Version' or @genericPartDataName = 'ICY')]/@genericPartDataName"/>
            </fo:block>
          </xsl:if>
        </fo:table-cell>
        
        <!-- Indenture: an X in the column of the part's own level (the digit in the last when it is deeper) -->
        <xsl:call-template name="ipd-level-cells">
          <xsl:with-param name="level" select="number($indenture)"/>
        </xsl:call-template>

        <!-- NOMENCLATURE column -->
        <fo:table-cell xsl:use-attribute-sets="ipd-cell">
          <fo:block>
            <xsl:apply-templates select="partSegment"/>
            <xsl:apply-templates select="partLocationSegment"/>
            <xsl:apply-templates select="locationRcmdSegment"/>
          </fo:block>
        </fo:table-cell>
        
        <!-- Model Version and ICY: generic part data of the part under those names -->
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center"><fo:block><xsl:text> </xsl:text><xsl:value-of select="genericPartDataGroup/genericPartData[@genericPartDataName = 'Model Version']/genericPartDataValue"/></fo:block></fo:table-cell>
        <fo:table-cell xsl:use-attribute-sets="ipd-cell-center"><fo:block><xsl:text> </xsl:text><xsl:value-of select="genericPartDataGroup/genericPartData[@genericPartDataName = 'ICY']/genericPartDataValue"/></fo:block></fo:table-cell>
      </fo:table-row>
    </xsl:for-each>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    INDENTURE INDICATOR                                -->
  <!-- ==================================================================== -->
  <xsl:template name="ipd-level-cells">
    <xsl:param name="level"/>
    <xsl:param name="n" select="1"/>
    <xsl:if test="$n &lt;= 5">
      <fo:table-cell xsl:use-attribute-sets="ipd-cell-center" padding="2pt 0pt">
        <fo:block font-weight="bold" text-decoration="underline">
          <xsl:choose>
            <xsl:when test="$level = $n and $n &lt; 5"><xsl:text>X</xsl:text></xsl:when>
            <xsl:when test="$n = 5 and $level &gt;= 5"><xsl:choose><xsl:when test="$level = 5"><xsl:text>X</xsl:text></xsl:when><xsl:otherwise><xsl:value-of select="$level"/></xsl:otherwise></xsl:choose></xsl:when>
            <xsl:otherwise><xsl:text> </xsl:text></xsl:otherwise>
          </xsl:choose>
        </fo:block>
      </fo:table-cell>
      <xsl:call-template name="ipd-level-cells">
        <xsl:with-param name="level" select="$level"/>
        <xsl:with-param name="n" select="$n + 1"/>
      </xsl:call-template>
    </xsl:if>
  </xsl:template>

  <xsl:template name="ipd-indenture">
    <xsl:param name="level"/>
    <xsl:if test="$level and $level > 1">
      <xsl:call-template name="ipd-indent-dots">
        <xsl:with-param name="count" select="$level - 1"/>
      </xsl:call-template>
    </xsl:if>
  </xsl:template>

  <xsl:template name="ipd-indent-dots">
    <xsl:param name="count"/>
    <xsl:if test="$count > 0">
      <xsl:text>.</xsl:text>
      <xsl:call-template name="ipd-indent-dots">
        <xsl:with-param name="count" select="$count - 1"/>
      </xsl:call-template>
    </xsl:if>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    ITEM SEQUENCE NUMBER                               -->
  <!-- ==================================================================== -->
  <xsl:template match="itemSeqNumber">
    <!-- This is handled in the catalogSeqNumber template -->
    <xsl:apply-templates/>
  </xsl:template>

  <!--
    partRef's real definition is in common.xsl, with supplyRef and spareRef —
    honouring $part.no.prefix and the manufacturer code, which a second copy
    here did not. See the comment there.
  -->
  <!-- ==================================================================== -->
  <!--                    PART SEGMENT                                       -->
  <!-- ==================================================================== -->
  <xsl:template match="partSegment">
    <xsl:apply-templates select="itemIdentData"/>
  </xsl:template>

  <xsl:template match="itemIdentData">
    <xsl:apply-templates select="descrForPart"/>
  </xsl:template>

  <xsl:template match="descrForPart">
    <fo:block>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    QUANTITY PER NEXT HIGHER ASSEMBLY                  -->
  <!-- ==================================================================== -->
  <xsl:template match="quantityPerNextHigherAssy">
    <fo:inline>
      <xsl:apply-templates/>
    </fo:inline>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    GENERIC PART DATA                                  -->
  <!-- ==================================================================== -->
  <xsl:template match="genericPartDataGroup">
    <fo:block font-size="7pt" font-style="italic">
      <xsl:apply-templates select="genericPartData"/>
    </fo:block>
  </xsl:template>

  <xsl:template match="genericPartData">
    <fo:inline>
      <xsl:value-of select="@genericPartDataName"/>
      <xsl:if test="genericPartDataValue and normalize-space(genericPartDataValue)">
        <xsl:text>: </xsl:text>
        <xsl:value-of select="genericPartDataValue"/>
      </xsl:if>
    </fo:inline>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    REASON FOR SELECTION                               -->
  <!-- ==================================================================== -->
  <xsl:template match="reasonForSelection">
    <!-- Usually not displayed, just used for data purposes -->
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    PART LOCATION SEGMENT                              -->
  <!-- ==================================================================== -->
  <xsl:template match="partLocationSegment">
    <xsl:if test="*">
      <fo:block font-size="8pt" space-before="2pt">
        <xsl:apply-templates/>
      </fo:block>
    </xsl:if>
  </xsl:template>

  <xsl:template match="descrForLocation">
    <fo:inline font-style="italic">
      <xsl:apply-templates/>
    </fo:inline>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    LOCATION RCMD SEGMENT                              -->
  <!-- ==================================================================== -->
  <xsl:template match="locationRcmdSegment">
    <xsl:if test="*">
      <fo:block font-size="7pt" space-before="2pt">
        <xsl:apply-templates/>
      </fo:block>
    </xsl:if>
  </xsl:template>

  <xsl:template match="locationRcmd">
    <fo:inline>
      <xsl:apply-templates/>
    </fo:inline>
  </xsl:template>

  <xsl:template match="service">
    <fo:inline font-weight="bold">Service: </fo:inline>
    <xsl:value-of select="."/>
    <xsl:text>  </xsl:text>
  </xsl:template>

  <xsl:template match="sourceMaintRecoverability">
    <fo:inline font-weight="bold">SMR: </fo:inline>
    <xsl:value-of select="."/>
    <xsl:text>  </xsl:text>
  </xsl:template>

  <!-- ==================================================================== -->
  <!--                    ADDITIONAL IPD ELEMENTS                            -->
  <!-- ==================================================================== -->
  
  <!-- Attaching parts -->
  <xsl:template match="attachingParts">
    <fo:block font-size="8pt" font-style="italic">
      <xsl:text>Attaching parts: </xsl:text>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Bulk item group -->
  <xsl:template match="bulkItemGroup">
    <fo:block>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Detail item group -->
  <xsl:template match="detailItemGroup">
    <fo:block>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Functional item group -->
  <xsl:template match="functionalItemGroup">
    <fo:block>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Kit item group -->
  <xsl:template match="kitItemGroup">
    <fo:block>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Wiring data group -->
  <xsl:template match="wiringDataGroup">
    <fo:block>
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Effectivity segment -->
  <xsl:template match="effectivitySegment">
    <fo:block font-size="8pt" font-style="italic">
      <xsl:apply-templates/>
    </fo:block>
  </xsl:template>

  <!-- Reference designator -->
  <xsl:template match="refDesignator">
    <fo:inline>
      <xsl:text>Ref: </xsl:text>
      <xsl:value-of select="@refDesValue"/>
    </fo:inline>
  </xsl:template>

  <!-- Unit of issue -->
  <xsl:template match="unitOfIssue">
    <fo:inline>
      <xsl:text> </xsl:text>
      <xsl:apply-templates/>
    </fo:inline>
  </xsl:template>

</xsl:stylesheet>
