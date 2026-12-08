<?xml version="1.0" encoding="UTF-8"?>
<!-- ********************************************************************
     JSS to XSL-FO: Page Setup Module

     Three page-sequence families, matching the stencil:
       cover  - classification banner top and bottom, no running head
       prelim - roman page numbers (i, ii, iii ...)
       body   - chapter-relative page numbers (1-1, 3-8 ...)
     ******************************************************************** -->
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"
  xmlns:fo="http://www.w3.org/1999/XSL/Format">

    <xsl:variable name="ls-margin-top"><xsl:choose><xsl:when test="$landscape.margin.top != ''"><xsl:value-of select="$landscape.margin.top"/></xsl:when><xsl:otherwise><xsl:value-of select="$page-margin-top"/></xsl:otherwise></xsl:choose></xsl:variable>
    <xsl:variable name="ls-margin-bottom"><xsl:choose><xsl:when test="$landscape.margin.bottom != ''"><xsl:value-of select="$landscape.margin.bottom"/></xsl:when><xsl:otherwise><xsl:value-of select="$page-margin-bottom"/></xsl:otherwise></xsl:choose></xsl:variable>
    <xsl:variable name="ls-body-top"><xsl:choose><xsl:when test="$landscape.body.margin.top != ''"><xsl:value-of select="$landscape.body.margin.top"/></xsl:when><xsl:otherwise><xsl:value-of select="$body-margin-top"/></xsl:otherwise></xsl:choose></xsl:variable>
    <xsl:variable name="ls-body-bottom"><xsl:choose><xsl:when test="$landscape.body.margin.bottom != ''"><xsl:value-of select="$landscape.body.margin.bottom"/></xsl:when><xsl:otherwise><xsl:value-of select="$body-margin-bottom"/></xsl:otherwise></xsl:choose></xsl:variable>
    <xsl:variable name="ls-before-extent"><xsl:choose><xsl:when test="$landscape.body.margin.top != ''"><xsl:value-of select="$landscape.body.margin.top"/></xsl:when><xsl:otherwise><xsl:value-of select="$region-before-extent"/></xsl:otherwise></xsl:choose></xsl:variable>
    <xsl:variable name="ls-after-extent"><xsl:choose><xsl:when test="$landscape.body.margin.bottom != ''"><xsl:value-of select="$landscape.body.margin.bottom"/></xsl:when><xsl:otherwise><xsl:value-of select="$region-after-extent"/></xsl:otherwise></xsl:choose></xsl:variable>

    <xsl:template name="layout-master-set">
        <fo:layout-master-set>

            <!-- ============ COVER (classification banner only) ============ -->
            <fo:simple-page-master master-name="cover"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-outer}">
                <fo:region-body margin-top="12mm" margin-bottom="12mm"/>
                <fo:region-before region-name="cover-before" extent="10mm" display-align="before"/>
                <fo:region-after region-name="cover-after" extent="10mm" display-align="after"/>
            </fo:simple-page-master>

            <!-- Standard cover with the date and authority block in its foot region (cover.authority.foot = 1): the cover master with a taller foot: the block, then the
                 classification banner at the very bottom. The foot is as tall as the block that left the body, so the body keeps its room. -->
            <xsl:if test="$cover.authority.foot = '1' and not($xjss)">
                <fo:simple-page-master master-name="cover-foot"
                  page-width="{$page-width}" page-height="{$page-height}"
                  margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
                  margin-left="{$margin-outer}" margin-right="{$margin-outer}">
                    <fo:region-body margin-top="12mm" margin-bottom="{$cover-foot-extent}"/>
                    <fo:region-before region-name="cover-before" extent="10mm" display-align="before"/>
                    <fo:region-after region-name="cover-foot-after" extent="{$cover-foot-extent}" display-align="after"/>
                </fo:simple-page-master>
            </xsl:if>

            <!-- L&T reference (ref.layout = 1): the cover and the title page on 25 mm margins all round (the reference's first section), the classification in the head, and the date and
                 authority block in a foot region above the classification at the bottom; lref-legend is the page that carries only the "intentionally left blank" legend, with no head or foot. -->
            <xsl:if test="$lref and not($xjss)">
                <fo:simple-page-master master-name="cover-lref"
                  page-width="{$page-width}" page-height="{$page-height}"
                  margin-top="10mm" margin-bottom="10mm"
                  margin-left="25mm" margin-right="25mm">
                    <fo:region-body margin-top="10mm" margin-bottom="{$cover-lref-foot}"/>
                    <fo:region-before region-name="cover-before" extent="10mm" display-align="before"/>
                    <fo:region-after region-name="cover-lref-after" extent="{$cover-lref-foot}" display-align="after"/>
                </fo:simple-page-master>
                <fo:simple-page-master master-name="lref-legend"
                  page-width="{$page-width}" page-height="{$page-height}"
                  margin-top="20mm" margin-bottom="15.8mm"
                  margin-left="25mm" margin-right="25mm">
                    <fo:region-body/>
                </fo:simple-page-master>
            </xsl:if>

            <!-- xignal-jss title page: a recto (binding margin on the left), no running head, and the date / authority block in the foot region, pinned
                 to the bottom of the page. The body starts 6.6 mm below the page margin so the first line sits at 766.4 pt, as the reference. -->
            <xsl:if test="$xjss">
                <fo:simple-page-master master-name="cover-xjss"
                  page-width="{$page-width}" page-height="{$page-height}"
                  margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
                  margin-left="{$margin-inner}" margin-right="{$margin-outer}">
                    <fo:region-body margin-top="{$cover-xjss-top}" margin-bottom="{$cover-xjss-foot}"/>
                    <fo:region-after region-name="cover-xjss-after" extent="{$cover-xjss-foot}" display-align="after"/>
                </fo:simple-page-master>
            </xsl:if>

            <!-- ============ PRELIM (roman numerals) ============ -->
            <fo:simple-page-master master-name="prelim-odd"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-inner}" margin-right="{$margin-outer}">
                <fo:region-body margin-top="{$body-margin-top}" margin-bottom="{$body-margin-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="prelim-before-odd" extent="{$region-before-extent}" display-align="before"/>
                <fo:region-after region-name="prelim-after-odd" extent="{$region-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:simple-page-master master-name="prelim-even"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body margin-top="{$body-margin-top}" margin-bottom="{$body-margin-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="prelim-before-even" extent="{$region-before-extent}" display-align="before"/>
                <fo:region-after region-name="prelim-after-even" extent="{$region-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <!-- Used when the front matter is forced to end on an even page
                 (force-page-count="end-on-even" in prelim-page-sequence) so
                 that Chapter 1 — which always opens on its own local page 1,
                 unconditionally styled as the odd/right-hand master — actually
                 lands on a true odd page of the finished PDF instead of
                 whatever parity the front matter's page count happened to
                 leave behind. -->
            <!-- Dedicated, undeclared flow names — see body-blank's own note
                 further down for why: an intentionally-blank page should
                 carry no running head/foot, and reusing prelim-before-even/
                 prelim-after-even (as this used to) pulled the ordinary
                 running furniture in anyway. -->
            <fo:simple-page-master master-name="prelim-blank"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body region-name="prelim-blank-body" margin-top="{$body-margin-top}" margin-bottom="{$body-margin-bottom}" background-image="url('{$blank.page.bg}')" background-repeat="no-repeat" background-position-horizontal="center" background-position-vertical="center"/>
                <fo:region-before region-name="prelim-before-blank" extent="{$region-before-extent}" display-align="before"/>
                <fo:region-after region-name="prelim-after-blank" extent="{$region-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:page-sequence-master master-name="prelim">
                <fo:repeatable-page-master-alternatives>
                    <fo:conditional-page-master-reference master-reference="prelim-blank" blank-or-not-blank="blank"/>
                    <fo:conditional-page-master-reference master-reference="prelim-odd" odd-or-even="odd"/>
                    <fo:conditional-page-master-reference master-reference="prelim-even" odd-or-even="even"/>
                </fo:repeatable-page-master-alternatives>
            </fo:page-sequence-master>

            <!-- ============ BODY (chapter-relative numbers) ============ -->
            <fo:simple-page-master master-name="body-odd"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-inner}" margin-right="{$margin-outer}">
                <fo:region-body margin-top="{$body-margin-top}" margin-bottom="{$body-margin-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="body-before-odd" extent="{$region-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-odd" extent="{$region-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:simple-page-master master-name="body-even"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body margin-top="{$body-margin-top}" margin-bottom="{$body-margin-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="body-before-even" extent="{$region-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-even" extent="{$region-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <!-- Used only when a chapter's own page-sequence is forced to end
                 on an even page (force-page-count="end-on-even" in
                 body-page-sequence), so the NEXT chapter can open on an odd
                 (right-hand) page. region-before/-after use their OWN flow
                 names, deliberately left without any fo:static-content
                 declared for them anywhere — an undeclared flow renders as
                 nothing, which is exactly right for a page whose only content
                 is the "intentionally blank" legend. Reusing body-before-even/
                 body-after-even here, as this used to, pulled in the ordinary
                 running head/foot (publication name, folio, classification)
                 onto a page meant to carry none of that — the direct S1000D
                 engine never had this bug because its own blank masters
                 already used dedicated, empty flow names. -->
            <fo:simple-page-master master-name="body-blank"
              page-width="{$page-width}" page-height="{$page-height}"
              margin-top="{$page-margin-top}" margin-bottom="{$page-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body region-name="body-blank-body" margin-top="{$body-margin-top}" margin-bottom="{$body-margin-bottom}" background-image="url('{$blank.page.bg}')" background-repeat="no-repeat" background-position-horizontal="center" background-position-vertical="center"/>
                <fo:region-before region-name="body-before-blank" extent="{$region-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-blank" extent="{$region-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:page-sequence-master master-name="bodypages">
                <fo:repeatable-page-master-alternatives>
                    <fo:conditional-page-master-reference master-reference="body-blank" blank-or-not-blank="blank"/>
                    <fo:conditional-page-master-reference master-reference="body-odd" odd-or-even="odd"/>
                    <fo:conditional-page-master-reference master-reference="body-even" odd-or-even="even"/>
                </fo:repeatable-page-master-alternatives>
            </fo:page-sequence-master>

            <!-- ============ BODY LANDSCAPE (wide tables / figures) ============ -->
            <!-- Width and height swapped; the inner margin still mirrors so the
                 binding edge stays consistent with the portrait pages. -->
            <fo:simple-page-master master-name="body-landscape-odd"
              page-width="{$page-height}" page-height="{$page-width}"
              margin-top="{$ls-margin-top}" margin-bottom="{$ls-margin-bottom}"
              margin-left="{$margin-inner}" margin-right="{$margin-outer}">
                <fo:region-body margin-top="{$ls-body-top}" margin-bottom="{$ls-body-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="body-before-odd" extent="{$ls-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-odd" extent="{$ls-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:simple-page-master master-name="body-landscape-even"
              page-width="{$page-height}" page-height="{$page-width}"
              margin-top="{$ls-margin-top}" margin-bottom="{$ls-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body margin-top="{$ls-body-top}" margin-bottom="{$ls-body-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="body-before-even" extent="{$ls-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-even" extent="{$ls-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <!-- Blank-verso equivalent for a chapter that ends mid-landscape-run.
                 Same dedicated, undeclared flow names as body-blank above. -->
            <fo:simple-page-master master-name="body-landscape-blank"
              page-width="{$page-height}" page-height="{$page-width}"
              margin-top="{$ls-margin-top}" margin-bottom="{$ls-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body region-name="body-blank-body" margin-top="{$ls-body-top}" margin-bottom="{$ls-body-bottom}" background-image="url('{$blank.page.bg}')" background-repeat="no-repeat" background-position-horizontal="center" background-position-vertical="center"/>
                <fo:region-before region-name="body-before-blank" extent="{$ls-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-blank" extent="{$ls-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:page-sequence-master master-name="bodypages-landscape">
                <fo:repeatable-page-master-alternatives>
                    <fo:conditional-page-master-reference master-reference="body-landscape-blank" blank-or-not-blank="blank"/>
                    <fo:conditional-page-master-reference master-reference="body-landscape-odd" odd-or-even="odd"/>
                    <fo:conditional-page-master-reference master-reference="body-landscape-even" odd-or-even="even"/>
                </fo:repeatable-page-master-alternatives>
            </fo:page-sequence-master>

            <!-- ============ BODY A3 LANDSCAPE (very wide tables) ============ -->
            <fo:simple-page-master master-name="body-a3-landscape"
              page-width="420mm" page-height="297mm"
              margin-top="{$ls-margin-top}" margin-bottom="{$ls-margin-bottom}"
              margin-left="{$margin-inner}" margin-right="{$margin-outer}">
                <fo:region-body margin-top="{$ls-body-top}" margin-bottom="{$ls-body-bottom}">
                    <xsl:call-template name="watermark-bg-attrs"/>
                </fo:region-body>
                <fo:region-before region-name="body-before-odd" extent="{$ls-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-odd" extent="{$ls-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <!--
              Blank-verso equivalent for a chapter that ends mid-A3-run.

              Without this the sequence had a single unconditional master, so a
              forced blank page was laid out on body-a3-landscape: running head
              and folio, and no "intentionally left blank" legend, because that
              legend only ever comes from the blank masters' region-body
              background. That is precisely how an A3 chapter ended with a
              silent, unmarked blank page.
            -->
            <fo:simple-page-master master-name="body-a3-landscape-blank"
              page-width="420mm" page-height="297mm"
              margin-top="{$ls-margin-top}" margin-bottom="{$ls-margin-bottom}"
              margin-left="{$margin-outer}" margin-right="{$margin-inner}">
                <fo:region-body region-name="body-blank-body" margin-top="{$ls-body-top}" margin-bottom="{$ls-body-bottom}" background-image="url('{$blank.page.bg}')" background-repeat="no-repeat" background-position-horizontal="center" background-position-vertical="center"/>
                <fo:region-before region-name="body-before-blank" extent="{$ls-before-extent}" display-align="before"/>
                <fo:region-after region-name="body-after-blank" extent="{$ls-after-extent}" display-align="after"/>
            </fo:simple-page-master>

            <fo:page-sequence-master master-name="bodypages-a3-landscape">
                <fo:repeatable-page-master-alternatives>
                    <fo:conditional-page-master-reference master-reference="body-a3-landscape-blank" blank-or-not-blank="blank"/>
                    <fo:conditional-page-master-reference master-reference="body-a3-landscape"/>
                </fo:repeatable-page-master-alternatives>
            </fo:page-sequence-master>

        </fo:layout-master-set>
    </xsl:template>

    <!-- Background watermark, applied to every non-cover region-body -->
    <xsl:template name="watermark-bg-attrs">
        <xsl:if test="$watermark.image.uri != ''">
            <xsl:attribute name="background-image">
                <xsl:text>url('</xsl:text>
                <xsl:value-of select="$watermark.image.uri"/>
                <xsl:text>')</xsl:text>
            </xsl:attribute>
            <xsl:attribute name="background-repeat"><xsl:value-of select="$watermark.repeat"/></xsl:attribute>
            <xsl:attribute name="background-position-horizontal">center</xsl:attribute>
            <xsl:attribute name="background-position-vertical">center</xsl:attribute>
        </xsl:if>
    </xsl:template>

    <!-- ==================================================================== -->
    <!--  Named page-sequence wrappers                                        -->
    <!-- ==================================================================== -->

    <!-- Cover page: classification banner, no header rule, no folio -->
    <xsl:variable name="cover-foot-extent">28mm</xsl:variable>
    <xsl:template name="cover-page-sequence">
        <xsl:param name="content"/>
        <xsl:param name="foot"/>
        <xsl:if test="$foot = '1' and not($xjss)">
            <!-- the date and authority block in the foot region, above the classification banner -->
            <fo:page-sequence master-reference="cover-foot" force-page-count="no-force">
                <fo:static-content flow-name="cover-before">
                    <xsl:call-template name="classification-banner"/>
                </fo:static-content>
                <fo:static-content flow-name="cover-foot-after">
                    <fo:block-container height="{$cover-foot-extent}" display-align="after">
                        <fo:block><xsl:call-template name="authority-block"/></fo:block>
                        <xsl:call-template name="classification-banner"/>
                    </fo:block-container>
                </fo:static-content>
                <fo:flow flow-name="xsl-region-body">
                    <xsl:copy-of select="$content"/>
                </fo:flow>
            </fo:page-sequence>
        </xsl:if>
        <xsl:if test="not($foot = '1' and not($xjss))">
        <fo:page-sequence master-reference="cover" force-page-count="no-force">
            <!-- xignal-jss prints no classification banner on its cover pages, as the reference. -->
            <xsl:if test="not($xjss)">
                <fo:static-content flow-name="cover-before">
                    <xsl:call-template name="classification-banner"/>
                </fo:static-content>
                <fo:static-content flow-name="cover-after">
                    <xsl:call-template name="classification-banner"/>
                </fo:static-content>
            </xsl:if>
            <fo:flow flow-name="xsl-region-body">
                <xsl:copy-of select="$content"/>
            </fo:flow>
        </fo:page-sequence>
        </xsl:if>
    </xsl:template>

    <!-- L&T reference cover / title page: the foot region is the date and authority block, 25 pt of space, then the classification line (baselines 758 / 772 / 810 pt on the reference). -->
    <xsl:variable name="cover-lref-foot">24mm</xsl:variable>
    <xsl:template name="cover-page-sequence-lref">
        <xsl:param name="content"/>
        <fo:page-sequence master-reference="cover-lref" force-page-count="no-force">
            <fo:static-content flow-name="cover-before">
                <xsl:call-template name="classification-banner"/>
            </fo:static-content>
            <fo:static-content flow-name="cover-lref-after">
                <!-- top aligned: the block starts at the top of the foot region (baselines 758 / 772 pt), the classification 25 pt below it (810 pt), as the reference prints them -->
                <fo:block-container height="{$cover-lref-foot}">
                    <fo:block padding-top="2pt" space-after="23pt"><xsl:call-template name="authority-block"/></fo:block>
                    <xsl:call-template name="classification-banner"/>
                </fo:block-container>
            </fo:static-content>
            <fo:flow flow-name="xsl-region-body">
                <xsl:copy-of select="$content"/>
            </fo:flow>
        </fo:page-sequence>
    </xsl:template>

    <!-- The page after a cover or title page: with legend = 1 only "This page is intentionally left blank." (no head, no foot, no classification); otherwise nothing at all. -->
    <xsl:template name="cover-blank-lref">
        <xsl:param name="legend">0</xsl:param>
        <xsl:choose>
            <!-- the legend is centred in a body 261.3 mm high (20 mm from the top, 15.8 mm from the foot): its baseline falls where the reference prints it (431 pt) -->
            <xsl:when test="$legend = '1'">
                <fo:page-sequence master-reference="lref-legend" force-page-count="no-force">
                    <fo:flow flow-name="xsl-region-body">
                        <fo:block-container height="261.3mm" display-align="center">
                            <fo:block text-align="center" font-weight="bold">
                                <xsl:call-template name="fm-label"><xsl:with-param name="override" select="$fm.label.title.blankPage"/><xsl:with-param name="default">This page is intentionally left blank.</xsl:with-param></xsl:call-template>
                            </fo:block>
                        </fo:block-container>
                    </fo:flow>
                </fo:page-sequence>
            </xsl:when>
            <xsl:otherwise>
                <fo:page-sequence master-reference="cover-lref" force-page-count="no-force">
                    <fo:flow flow-name="xsl-region-body"><fo:block>&#160;</fo:block></fo:flow>
                </fo:page-sequence>
            </xsl:otherwise>
        </xsl:choose>
    </xsl:template>

    <!-- xignal-jss title page: the date and authority block sits in the foot region, 11.2 mm above the bottom margin (last baseline 51.8 pt). -->
    <xsl:variable name="cover-xjss-top">6.95mm</xsl:variable>
    <xsl:variable name="cover-xjss-foot">26mm</xsl:variable>
    <xsl:template name="cover-page-sequence-xjss">
        <xsl:param name="content"/>
        <fo:page-sequence master-reference="cover-xjss" force-page-count="no-force">
            <fo:static-content flow-name="cover-xjss-after">
                <fo:block padding-bottom="30.7pt" line-height="1.2">
                    <xsl:call-template name="authority-block"/>
                </fo:block>
            </fo:static-content>
            <fo:flow flow-name="xsl-region-body" line-height="1.2">
                <xsl:copy-of select="$content"/>
            </fo:flow>
        </fo:page-sequence>
    </xsl:template>

    <!--
      One prelim "part" (proprietary, foreword, record of changes, ...) per
      call, each its own page-sequence so it can be individually forced to
      open on an odd (right-hand) page and end on an even one — the same
      right-hand-opening convention as chapters, applied to the front matter.
      Roman numbering stays continuous across parts: only the very first part
      resets to page 1; every later part continues via initial-page-number
      "auto", which correctly lands on an odd page because the previous part's
      own end-on-even always finished on an even one.
    -->
    <xsl:template name="prelim-part-sequence">
        <xsl:param name="content"/>
        <!-- '1' only for the opening part (proprietary); every later part
             carries on the roman folio instead of restarting it. -->
        <xsl:param name="first">0</xsl:param>
        <xsl:if test="normalize-space(string($content)) != ''">
            <fo:page-sequence master-reference="prelim" format="i">
                <xsl:attribute name="initial-page-number">
                    <xsl:choose>
                        <!-- xignal-jss: the title page and its blank verso are pages i and ii (unnumbered), so the first numbered page is iii. -->
                        <xsl:when test="$first = '1' and $xjss">3</xsl:when>
                        <xsl:when test="$first = '1'">1</xsl:when>
                        <xsl:otherwise>auto</xsl:otherwise>
                    </xsl:choose>
                </xsl:attribute>
                <xsl:attribute name="force-page-count">
                    <xsl:choose>
                        <xsl:when test="$blank.versos = '1'">end-on-even</xsl:when>
                        <xsl:otherwise>no-force</xsl:otherwise>
                    </xsl:choose>
                </xsl:attribute>
                <fo:static-content flow-name="prelim-before-odd">
                    <xsl:call-template name="running-head"/>
                </fo:static-content>
                <fo:static-content flow-name="prelim-before-even">
                    <xsl:call-template name="running-head">
                        <xsl:with-param name="align">left</xsl:with-param>
                    </xsl:call-template>
                </fo:static-content>
                <fo:static-content flow-name="prelim-after-odd">
                    <xsl:call-template name="running-foot">
                        <xsl:with-param name="align">right</xsl:with-param>
                    </xsl:call-template>
                </fo:static-content>
                <fo:static-content flow-name="prelim-after-even">
                    <xsl:call-template name="running-foot">
                        <xsl:with-param name="align">left</xsl:with-param>
                    </xsl:call-template>
                </fo:static-content>
                <!-- The pad pages that close a prelim part carry the running head and foot, as every other page does (in every profile, not only xignal-jss).
                     A forced blank page is always a verso. -->
                <fo:static-content flow-name="prelim-before-blank">
                    <xsl:call-template name="running-head"><xsl:with-param name="align">left</xsl:with-param></xsl:call-template>
                </fo:static-content>
                <fo:static-content flow-name="prelim-after-blank">
                    <xsl:call-template name="running-foot"><xsl:with-param name="align">left</xsl:with-param></xsl:call-template>
                </fo:static-content>
                <!-- Note: no static-content for prelim-blank-body — the XSL-FO
                     spec forbids static-content targeting region-body, so the
                     "intentionally left blank" text there comes from a
                     background-image on that region instead (see the
                     prelim-blank simple-page-master above). -->
                <fo:flow flow-name="xsl-region-body" line-height="{$line-height}">
                    <xsl:copy-of select="$content"/>
                </fo:flow>
            </fo:page-sequence>
        </xsl:if>
    </xsl:template>

    <!--
      Body pages. Each chapter is its own page-sequence restarting at 1, and
      the folio is rendered as "<chapter>-<page>" (1-1, 1-2, 3-8 ...). This is
      the only way to get chapter-relative folios in XSL-FO, since fo:page-number
      can not be offset per chapter.
    -->
    <xsl:template name="body-page-sequence">
        <xsl:param name="content"/>
        <xsl:param name="chapter-number"/>
        <!-- '', 'landscape' (A4 rotated) or 'a3-landscape' -->
        <xsl:param name="orientation"/>
        <!-- '1' for a chapter's opening sequence, which restarts the folio at
             1; '0' for the continuation sequences created by an orientation
             change part-way through, which must carry on from the previous
             page so the chapter numbers stay unbroken. -->
        <xsl:param name="first">1</xsl:param>
        <!-- '1' for the chapter's LAST page-sequence (the common case: a
             chapter with a single orientation has exactly one sequence, which
             is both first and last), so a later chapter always opens on an
             odd (right-hand) page. Also '1' at either edge of a landscape
             run (see emit-orientation-runs in body.xsl) — a landscape run is
             a physically distinct print unit, and leaving it an odd number
             of pages runs everything after it one page out of step with the
             rest of the book. '0' everywhere else: padding an ORDINARY
             mid-chapter orientation split too would scatter spurious blank
             pages through the middle of a chapter for no print reason. -->
        <xsl:param name="last">1</xsl:param>
        <xsl:variable name="master">
            <xsl:choose>
                <xsl:when test="$orientation = 'a3-landscape'">bodypages-a3-landscape</xsl:when>
                <xsl:when test="$orientation = 'landscape'">bodypages-landscape</xsl:when>
                <xsl:otherwise>bodypages</xsl:otherwise>
            </xsl:choose>
        </xsl:variable>
        <!--
          The page this sequence is actually laid out on, for running-foot's
          side notes (side.note.text / "Produced by"): body-landscape-* swaps
          $page-width and $page-height on its own simple-page-master, and
          body-a3-landscape is a fixed 420x297 regardless of either parameter
          — see the identical note on this in the S1000D engine's
          pagesetup.xsl. Passed down rather than read directly by
          side-notes/side-note-line, because this is the one place that
          already knows which of the three orientations is in play; nothing
          below it does.
        -->
        <xsl:variable name="page-h">
            <xsl:choose>
                <xsl:when test="$orientation = 'a3-landscape'">297mm</xsl:when>
                <xsl:when test="$orientation = 'landscape'"><xsl:value-of select="$page-width"/></xsl:when>
                <xsl:otherwise><xsl:value-of select="$page-height"/></xsl:otherwise>
            </xsl:choose>
        </xsl:variable>
        <xsl:variable name="page-w">
            <xsl:choose>
                <xsl:when test="$orientation = 'a3-landscape'">420mm</xsl:when>
                <xsl:when test="$orientation = 'landscape'"><xsl:value-of select="$page-height"/></xsl:when>
                <xsl:otherwise><xsl:value-of select="$page-width"/></xsl:otherwise>
            </xsl:choose>
        </xsl:variable>
        <!--
          end-on-even, on the chapter's closing sequence, pads with exactly one
          extra page (styled via the "*-blank" masters' blank-or-not-blank
          condition, which carries the "intentionally left blank" legend) when
          the chapter would otherwise end on an odd page, so the next chapter's
          own initial-page-number="1" always lands on the odd/body-odd
          "right-hand" master. If the chapter already ends even, no page is
          added.

          This applies whatever the closing sequence's orientation, A3
          included. A3 landscape used to be exempted on the grounds that its
          page-sequence-master has no odd/even alternation — but that is about
          which master a page gets, not about how many pages the chapter has.
          A chapter ending on a right-hand A3 page still leaves the next
          chapter opening on a left-hand one, and still owes the reader a page
          marked as deliberately empty.
        -->
        <xsl:variable name="centre">
            <xsl:if test="$landscape.furniture.align = 'center' and ($orientation = 'landscape' or $orientation = 'a3-landscape')">1</xsl:if>
        </xsl:variable>
        <fo:page-sequence master-reference="{$master}" format="1">
            <xsl:attribute name="force-page-count">
                <xsl:choose>
                    <xsl:when test="$last = '1' and $blank.versos = '1'">end-on-even</xsl:when>
                    <xsl:otherwise>no-force</xsl:otherwise>
                </xsl:choose>
            </xsl:attribute>
            <xsl:attribute name="initial-page-number">
                <xsl:choose>
                    <xsl:when test="$first = '1'">1</xsl:when>
                    <xsl:otherwise>auto</xsl:otherwise>
                </xsl:choose>
            </xsl:attribute>
            <fo:static-content flow-name="body-before-odd">
                <xsl:call-template name="running-head">
                    <xsl:with-param name="centre" select="$centre"/>
                    <xsl:with-param name="classification-color">black</xsl:with-param>
                </xsl:call-template>
            </fo:static-content>
            <fo:static-content flow-name="body-before-even">
                <xsl:call-template name="running-head">
                    <xsl:with-param name="centre" select="$centre"/>
                    <xsl:with-param name="align">left</xsl:with-param>
                    <xsl:with-param name="classification-color">black</xsl:with-param>
                </xsl:call-template>
            </fo:static-content>
            <fo:static-content flow-name="body-after-odd">
                <xsl:call-template name="running-foot">
                    <xsl:with-param name="centre" select="$centre"/>
                    <xsl:with-param name="align">right</xsl:with-param>
                    <xsl:with-param name="chapter-number" select="$chapter-number"/>
                    <xsl:with-param name="page-h" select="$page-h"/>
                    <xsl:with-param name="page-w" select="$page-w"/>
                    <xsl:with-param name="classification-color">black</xsl:with-param>
                </xsl:call-template>
            </fo:static-content>
            <fo:static-content flow-name="body-after-even">
                <xsl:call-template name="running-foot">
                    <xsl:with-param name="centre" select="$centre"/>
                    <xsl:with-param name="align">left</xsl:with-param>
                    <xsl:with-param name="chapter-number" select="$chapter-number"/>
                    <xsl:with-param name="page-h" select="$page-h"/>
                    <xsl:with-param name="page-w" select="$page-w"/>
                    <xsl:with-param name="classification-color">black</xsl:with-param>
                </xsl:call-template>
            </fo:static-content>
            <!-- The pad page that closes a chapter carries the running head, the foot and the page number like any other page; only the region-body
                 legend ("This page is intentionally left blank") comes from the background image. A forced blank page is always a verso. -->
            <fo:static-content flow-name="body-before-blank">
                <xsl:call-template name="running-head">
                    <xsl:with-param name="centre" select="$centre"/>
                    <xsl:with-param name="align">left</xsl:with-param>
                    <xsl:with-param name="classification-color">black</xsl:with-param>
                </xsl:call-template>
            </fo:static-content>
            <fo:static-content flow-name="body-after-blank">
                <xsl:call-template name="running-foot">
                    <xsl:with-param name="centre" select="$centre"/>
                    <xsl:with-param name="align">left</xsl:with-param>
                    <xsl:with-param name="chapter-number" select="$chapter-number"/>
                    <xsl:with-param name="page-h" select="$page-h"/>
                    <xsl:with-param name="page-w" select="$page-w"/>
                    <xsl:with-param name="classification-color">black</xsl:with-param>
                </xsl:call-template>
            </fo:static-content>
            <!-- No static-content for body-blank-body — see the equivalent
                 note in prelim-page-sequence; the legend comes from the
                 body-blank master's region-body background-image instead. -->
            <fo:flow flow-name="xsl-region-body" line-height="{$line-height}">
                <xsl:copy-of select="$content"/>
            </fo:flow>
        </fo:page-sequence>
    </xsl:template>

</xsl:stylesheet>
